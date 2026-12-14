//! Runs against the real Trustless Work escrow Wasm (vendor/tw_escrow.wasm, the one
//! deployed on testnet), so release, fee and role checks are theirs, not a mock's.
extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Ledger},
    token::StellarAssetClient,
    vec, Address, BytesN, Env, String, Symbol,
};

/// Stands in for Reflector's forex feed: 1 BRL = 0.18 USD, 14 decimals, priced at `PRICE_AT`.
#[contract]
struct MockOracle;
const PRICE_AT: u64 = DEADLINE - 10_000;
#[contractimpl]
impl MockOracle {
    pub fn lastprice(env: Env, asset: reflector::Asset) -> Option<reflector::PriceData> {
        match asset {
            reflector::Asset::Other(s) if s == Symbol::new(&env, "BRL") => Some(reflector::PriceData { price: 18_000_000_000_000, timestamp: PRICE_AT }),
            _ => None,
        }
    }
    pub fn decimals(_env: Env) -> u32 {
        14
    }
}

const UNIT: i128 = 10_000_000; // 1 USDC, 7 decimals
const BOND: i128 = UNIT;
const WINDOW: u64 = 7 * 86_400;
const DEADLINE: u64 = 1_000_000;

struct T {
    env: Env,
    lonca: LoncaClient<'static>,
    token: TokenClient<'static>,
    mint: StellarAssetClient<'static>,
    sponsor: Address,
    tw_fee: Address,
    treasury: Address,
    arbiter: Address,
}

fn setup() -> T {
    let env = Env::default();
    env.mock_all_auths();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().set_timestamp(DEADLINE - 10_000);

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = TokenClient::new(&env, &sac.address());
    let mint = StellarAssetClient::new(&env, &sac.address());
    let tw_wasm = env.deployer().upload_contract_wasm(tw::WASM);
    let tw_fee = Address::generate(&env);
    let treasury = Address::generate(&env);
    let arbiter = Address::generate(&env);
    let oracle = env.register(MockOracle, ());
    let cfg = Config {
        admin: Address::generate(&env),
        token: sac.address(),
        tw_wasm,
        tw_fee: tw_fee.clone(),
        treasury: treasury.clone(),
        bond: BOND,
        judge_window: WINDOW,
        arbiter: arbiter.clone(),
        oracle,
        max_price_age: 3600,
    };
    let id = env.register(Lonca, (cfg,));
    let lonca = LoncaClient::new(&env, &id);
    let sponsor = Address::generate(&env);
    mint.mint(&sponsor, &(1_000 * UNIT));
    T { env, lonca, token, mint, sponsor, tw_fee, treasury, arbiter }
}

impl T {
    fn open(&self, prizes: &[i128], agents: bool) -> u64 {
        let mut p = Vec::new(&self.env);
        for x in prizes {
            p.push_back(x * UNIT);
        }
        self.lonca.create_bounty(
            &self.sponsor,
            &Kind::Content,
            &String::from_str(&self.env, "Write a Soroban tutorial"),
            &BytesN::from_array(&self.env, &[7; 32]),
            &p,
            &DEADLINE,
            &agents,
            &None,
        )
    }
    fn hunter(&self) -> Address {
        let a = Address::generate(&self.env);
        self.mint.mint(&a, &(5 * UNIT));
        a
    }
    fn submit(&self, id: u64, who: &Address, agent: bool) {
        self.lonca.submit(&id, who, &BytesN::from_array(&self.env, &[1; 32]), &agent, &Vec::new(&self.env));
    }
    fn at(&self, t: u64) {
        self.env.ledger().set_timestamp(t);
    }
    /// Pays every entry what it is owed after the bounty closes, as the platform does.
    fn claim_all(&self, id: u64) {
        for a in self.lonca.bounty(&id).submitters.iter() {
            self.lonca.claim(&id, &a);
        }
    }
    fn bal(&self, a: &Address) -> i128 {
        self.token.balance(a)
    }
}

/// What a winner receives for a prize: Trustless Work keeps 0.3% on release.
fn net(usdc: i128) -> i128 {
    usdc * UNIT - usdc * UNIT * 30 / 10_000
}

#[test]
fn prize_is_locked_in_a_trustless_work_escrow_at_creation() {
    let t = setup();
    let id = t.open(&[300, 200, 100], true);
    let b = t.lonca.bounty(&id);
    assert_eq!(t.bal(&b.escrow), 600 * UNIT);
    assert_eq!(t.bal(&t.sponsor), 400 * UNIT);
    // Every escrow role is the Lonca contract — nobody else can move the prize.
    let e = tw::Client::new(&t.env, &b.escrow).get_escrow();
    let me = t.lonca.address.clone();
    assert_eq!(e.roles.approver, me);
    assert_eq!(e.roles.release_signer, me);
    assert_eq!(e.roles.dispute_resolver, me);
    assert_eq!(e.roles.platform, me);
    assert_eq!(e.roles.service_provider, me);
    assert!(e.milestones.iter().all(|m| m.receiver == me));
    assert_eq!(t.lonca.count(), 1);
}

#[test]
fn award_pays_winners_in_order_and_refunds_bonds() {
    let t = setup();
    let id = t.open(&[300, 200, 100], true);
    let (a, b, c) = (t.hunter(), t.hunter(), t.hunter());
    for h in [&a, &b, &c] {
        t.submit(id, h, false);
    }
    assert_eq!(t.bal(&t.lonca.address), 3 * BOND);
    t.at(DEADLINE);
    t.lonca.award(&id, &vec![&t.env, b.clone(), a.clone(), c.clone()]);
    t.claim_all(id);

    assert_eq!(t.bal(&b), 5 * UNIT + net(300));
    assert_eq!(t.bal(&a), 5 * UNIT + net(200));
    assert_eq!(t.bal(&c), 5 * UNIT + net(100));
    assert_eq!(t.bal(&t.tw_fee), 600 * UNIT * 30 / 10_000);
    assert_eq!(t.bal(&t.lonca.address), 0);
    assert_eq!(t.bal(&t.lonca.bounty(&id).escrow), 0);
    assert_eq!(t.lonca.wins(&b), vec![&t.env, Win { bounty: id, rank: 1, amount: net(300) }]);
    assert_eq!(t.lonca.bounty(&id).status, Status::Awarded);
}

#[test]
fn unused_prizes_return_to_the_sponsor() {
    let t = setup();
    let id = t.open(&[300, 200, 100], true);
    let a = t.hunter();
    t.submit(id, &a, false);
    t.at(DEADLINE + 1);
    t.lonca.award(&id, &vec![&t.env, a.clone()]);
    t.claim_all(id);
    assert_eq!(t.bal(&a), 5 * UNIT + net(300));
    assert_eq!(t.bal(&t.sponsor), 400 * UNIT + net(200) + net(100));
}

#[test]
fn ghosting_sponsor_cannot_keep_the_prize() {
    let t = setup();
    let id = t.open(&[300, 200, 100], true);
    let (a, b, spam) = (t.hunter(), t.hunter(), t.hunter());
    for h in [&a, &b, &spam] {
        t.submit(id, h, true);
    }
    t.at(DEADLINE + 3600);
    t.lonca.reject(&id, &spam);
    // The bond is held until the bounty closes, in case the rejection is overturned.
    assert_eq!(t.bal(&t.treasury), 0);

    // Before the judging window ends, nobody can force a settlement.
    t.at(DEADLINE + WINDOW - 1);
    assert_eq!(t.lonca.try_settle(&id), Err(Ok(Error::TooEarly.into())));

    // After it, anyone can: the prize splits between the two valid submissions.
    t.at(DEADLINE + WINDOW);
    t.lonca.settle(&id);
    t.claim_all(id);
    let total = net(300) + net(200) + net(100);
    assert_eq!(t.bal(&a), 5 * UNIT + total / 2);
    assert_eq!(t.bal(&b), 5 * UNIT + total / 2);
    assert_eq!(t.bal(&spam), 4 * UNIT);
    assert_eq!(t.bal(&t.treasury), BOND);
    assert_eq!(t.lonca.wins(&a).get(0).unwrap().rank, 0);
    assert_eq!(t.lonca.bounty(&id).status, Status::Settled);
    // And the sponsor can no longer award afterwards.
    assert_eq!(t.lonca.try_award(&id, &vec![&t.env, a.clone()]), Err(Ok(Error::Settled.into())));
}

#[test]
fn settle_without_valid_submissions_refunds_the_sponsor() {
    let t = setup();
    let id = t.open(&[100], false);
    t.at(DEADLINE + WINDOW);
    t.lonca.settle(&id);
    t.claim_all(id);
    assert_eq!(t.bal(&t.sponsor), 900 * UNIT + net(100));
}

#[test]
fn submission_records_landing_time_as_priority_proof() {
    let t = setup();
    let id = t.open(&[100], true);
    let (a, b) = (t.hunter(), t.hunter());
    t.at(DEADLINE - 500);
    t.submit(id, &a, false);
    t.at(DEADLINE - 100);
    t.submit(id, &b, false);
    let sa = t.lonca.submission(&id, &a).unwrap();
    let sb = t.lonca.submission(&id, &b).unwrap();
    assert!(sa.at < sb.at);
    assert_eq!(sa.hash, BytesN::from_array(&t.env, &[1; 32]));
}

#[test]
fn rules_reject_bad_calls() {
    let t = setup();
    let none: [i128; 0] = [];
    assert_eq!(
        t.lonca.try_create_bounty(
            &t.sponsor, &Kind::Bug, &String::from_str(&t.env, "x"),
            &BytesN::from_array(&t.env, &[0; 32]), &Vec::from_slice(&t.env, &none), &DEADLINE, &true, &None),
        Err(Ok(Error::BadPrizes.into()))
    );
    let id = t.open(&[100, 50], false);
    let (a, b) = (t.hunter(), t.hunter());

    let h = BytesN::from_array(&t.env, &[1; 32]);
    let solo = Vec::new(&t.env);
    assert_eq!(t.lonca.try_submit(&id, &a, &h, &true, &solo), Err(Ok(Error::AgentsNotAllowed.into())));
    assert_eq!(t.lonca.try_submit(&id, &t.sponsor, &h, &false, &solo), Err(Ok(Error::SponsorCannotSubmit.into())));
    t.submit(id, &a, false);
    assert_eq!(t.lonca.try_submit(&id, &a, &h, &false, &solo), Err(Ok(Error::AlreadySubmitted.into())));

    // Too early to award; then winners must have submitted, be distinct, and fit the prizes.
    assert_eq!(t.lonca.try_award(&id, &vec![&t.env, a.clone()]), Err(Ok(Error::TooEarly.into())));
    t.at(DEADLINE);
    assert_eq!(t.lonca.try_submit(&id, &b, &h, &false, &solo), Err(Ok(Error::Closed.into())));
    assert_eq!(t.lonca.try_award(&id, &vec![&t.env, b.clone()]), Err(Ok(Error::BadWinners.into())));
    assert_eq!(t.lonca.try_award(&id, &vec![&t.env, a.clone(), a.clone()]), Err(Ok(Error::BadWinners.into())));
    t.lonca.reject(&id, &a);
    assert_eq!(t.lonca.try_award(&id, &vec![&t.env, a.clone()]), Err(Ok(Error::BadWinners.into())));
}

#[test]
fn only_the_sponsor_can_award() {
    let env = Env::default();
    let t = setup();
    let id = t.open(&[100], true);
    let a = t.hunter();
    t.submit(id, &a, false);
    t.at(DEADLINE);
    // Drop the blanket auth mock: an award call without the sponsor's signature must fail.
    t.env.set_auths(&[]);
    assert!(t.lonca.try_award(&id, &vec![&t.env, a.clone()]).is_err());
    drop(env);
}

#[test]
fn local_currency_prize_is_locked_at_the_reflector_price() {
    let t = setup();
    let brl = Some(Symbol::new(&t.env, "BRL"));
    let prizes = vec![&t.env, 500 * UNIT, 100 * UNIT]; // 500 and 100 BRL
    let id = t.lonca.create_bounty(
        &t.sponsor, &Kind::Design, &String::from_str(&t.env, "Logo for a Sao Paulo cafe"),
        &BytesN::from_array(&t.env, &[3; 32]), &prizes, &DEADLINE, &true, &brl,
    );
    let b = t.lonca.bounty(&id);
    // 500 BRL x 0.18 = 90 USDC; 100 BRL = 18 USDC. That is what the escrow holds.
    assert_eq!(b.prizes, vec![&t.env, 90 * UNIT, 18 * UNIT]);
    assert_eq!(t.bal(&b.escrow), 108 * UNIT);
    assert!(b.fiat);
    let q = t.lonca.quote(&id).unwrap();
    assert_eq!(q.local, prizes);
    assert_eq!(q.at, PRICE_AT);

    // A price older than an hour, or a currency the feed lacks, is refused.
    t.at(PRICE_AT + 3601);
    assert_eq!(
        t.lonca.try_create_bounty(&t.sponsor, &Kind::Design, &String::from_str(&t.env, "x"),
            &BytesN::from_array(&t.env, &[3; 32]), &prizes, &DEADLINE, &true, &brl),
        Err(Ok(Error::StalePrice.into()))
    );
    t.at(PRICE_AT);
    assert_eq!(
        t.lonca.try_create_bounty(&t.sponsor, &Kind::Design, &String::from_str(&t.env, "x"),
            &BytesN::from_array(&t.env, &[3; 32]), &prizes, &DEADLINE, &true, &Some(Symbol::new(&t.env, "TRY"))),
        Err(Ok(Error::NoPrice.into()))
    );
}

#[test]
fn team_prize_splits_by_shares_and_each_member_gets_a_badge() {
    let t = setup();
    let id = t.open(&[100], true);
    let (lead, m1, m2) = (t.hunter(), Address::generate(&t.env), Address::generate(&t.env));
    let id2 = t.open(&[10], true);
    let team = vec![&t.env,
        Share { to: lead.clone(), bps: 5_000 }, Share { to: m1.clone(), bps: 3_000 }, Share { to: m2.clone(), bps: 2_000 }];
    t.lonca.submit(&id, &lead, &BytesN::from_array(&t.env, &[1; 32]), &false, &team);
    t.at(DEADLINE);
    t.lonca.award(&id, &vec![&t.env, lead.clone()]);
    t.claim_all(id);
    let won = net(100);
    assert_eq!(t.bal(&m1), won * 3_000 / 10_000);
    assert_eq!(t.bal(&m2), won - won * 5_000 / 10_000 - won * 3_000 / 10_000);
    assert_eq!(t.bal(&lead), 5 * UNIT + won * 5_000 / 10_000); // bond back too
    assert_eq!(t.lonca.balance(&m2), 1);

    // Shares must add up to 100%, without duplicates.
    t.at(DEADLINE - 1);
    let bad = vec![&t.env, Share { to: m1.clone(), bps: 6_000 }, Share { to: m1.clone(), bps: 4_000 }];
    let a = t.hunter();
    assert_eq!(t.lonca.try_submit(&id2, &a, &BytesN::from_array(&t.env, &[1; 32]), &false, &bad), Err(Ok(Error::BadTeam.into())));
}

#[test]
fn appeal_blocks_awards_until_the_arbiter_overturns() {
    let t = setup();
    let id = t.open(&[300, 100], true);
    let (a, b) = (t.hunter(), t.hunter());
    t.submit(id, &a, false);
    t.submit(id, &b, false);
    t.lonca.reject(&id, &a);
    assert_eq!(t.lonca.try_dispute(&id, &b), Err(Ok(Error::NotRejected.into())));

    t.lonca.dispute(&id, &a);
    assert_eq!(t.lonca.bounty(&id).disputes, 1);
    assert_eq!(t.lonca.try_dispute(&id, &a), Err(Ok(Error::AlreadyAppealed.into())));

    // No award while an appeal is open.
    t.at(DEADLINE);
    assert_eq!(t.lonca.try_award(&id, &vec![&t.env, b.clone()]), Err(Ok(Error::DisputeOpen.into())));

    // Only the arbiter rules; overturning restores the entry.
    t.lonca.resolve(&id, &a, &true);
    assert_eq!(t.lonca.bounty(&id).disputes, 0);

    t.lonca.award(&id, &vec![&t.env, a.clone(), b.clone()]);
    t.claim_all(id);
    assert_eq!(t.bal(&a), 5 * UNIT + net(300));
    assert_eq!(t.bal(&b), 5 * UNIT + net(100));
    assert_eq!(t.bal(&t.treasury), 0);
    assert_eq!(t.bal(&t.lonca.address), 0);
}

#[test]
fn unanswered_appeal_lets_the_rejection_stand_at_settle() {
    let t = setup();
    let id = t.open(&[100], true);
    let (a, b) = (t.hunter(), t.hunter());
    t.submit(id, &a, false);
    t.submit(id, &b, false);
    t.lonca.reject(&id, &a);
    t.lonca.dispute(&id, &a);
    t.at(DEADLINE + WINDOW);
    t.lonca.settle(&id);
    t.claim_all(id);
    assert_eq!(t.bal(&b), 5 * UNIT + net(100));
    assert_eq!(t.bal(&a), 4 * UNIT);
    assert_eq!(t.bal(&t.treasury), BOND);
    assert_eq!(t.bal(&t.lonca.address), 0);
}

#[test]
fn winner_badge_reads_like_a_token_but_cannot_move() {
    let t = setup();
    let id = t.open(&[10], true);
    let a = t.hunter();
    t.submit(id, &a, false);
    t.at(DEADLINE);
    t.lonca.award(&id, &vec![&t.env, a.clone()]);
    t.claim_all(id);
    assert_eq!(t.lonca.symbol(), String::from_str(&t.env, "LWIN"));
    assert_eq!(t.lonca.decimals(), 0);
    assert_eq!(t.lonca.balance(&a), 1);
    let other = Address::generate(&t.env);
    assert_eq!(t.lonca.try_transfer(&a, &other, &1), Err(Ok(Error::NonTransferable.into())));
}

#[test]
fn only_the_arbiter_resolves() {
    let t = setup();
    let id = t.open(&[10], true);
    let a = t.hunter();
    t.submit(id, &a, false);
    t.lonca.reject(&id, &a);
    t.lonca.dispute(&id, &a);
    t.env.set_auths(&[]);
    assert!(t.lonca.try_resolve(&id, &a, &true).is_err());
    let _ = &t.arbiter;
}

#[test]
fn entrant_can_withdraw_before_the_deadline_and_get_the_bond_back() {
    let t = setup();
    let id = t.open(&[100], true);
    let (a, b) = (t.hunter(), t.hunter());
    t.submit(id, &a, false);
    t.submit(id, &b, false);
    t.lonca.withdraw(&id, &a);
    assert_eq!(t.bal(&a), 5 * UNIT);
    assert_eq!(t.lonca.submission(&id, &a), None);
    assert_eq!(t.lonca.bounty(&id).submitters, vec![&t.env, b.clone()]);
    // Withdrawing frees the address to enter again.
    t.submit(id, &a, false);
    assert_eq!(t.lonca.bounty(&id).submitters.len(), 2);
    // Spam can't withdraw to dodge losing its bond.
    t.lonca.reject(&id, &b);
    assert_eq!(t.lonca.try_withdraw(&id, &b), Err(Ok(Error::CannotWithdraw.into())));
    // Nor can anyone after entries close.
    t.at(DEADLINE);
    assert_eq!(t.lonca.try_withdraw(&id, &a), Err(Ok(Error::Closed.into())));
}

#[test]
fn sponsor_can_extend_only_while_nobody_has_entered() {
    let t = setup();
    let id = t.open(&[100], true);
    let later = DEADLINE + 3 * 86_400;
    t.lonca.extend(&id, &later);
    let b = t.lonca.bounty(&id);
    assert_eq!(b.deadline, later);
    assert_eq!(b.judge_end, later + WINDOW);
    assert_eq!(t.lonca.try_extend(&id, &(later - 1)), Err(Ok(Error::BadDeadline.into())));
    assert_eq!(t.lonca.try_extend(&id, &(DEADLINE + 90 * 86_400)), Err(Ok(Error::BadDeadline.into())));
    let a = t.hunter();
    t.submit(id, &a, false);
    assert_eq!(t.lonca.try_extend(&id, &(later + 86_400)), Err(Ok(Error::HasEntries.into())));
}

#[test]
fn bug_tiers_pay_only_the_tiers_found() {
    let t = setup();
    // Critical, high, medium.
    let id = t.open(&[400, 200, 100], true);
    let (a, b) = (t.hunter(), t.hunter());
    t.submit(id, &a, false);
    t.submit(id, &b, false);
    t.at(DEADLINE);
    // Same place twice, or a place that doesn't exist: refused.
    assert_eq!(t.lonca.try_award_places(&id, &vec![&t.env, 2u32, 2u32], &vec![&t.env, a.clone(), b.clone()]), Err(Ok(Error::BadWinners.into())));
    assert_eq!(t.lonca.try_award_places(&id, &vec![&t.env, 3u32], &vec![&t.env, a.clone()]), Err(Ok(Error::BadWinners.into())));
    // One high and one medium finding; nothing critical.
    t.lonca.award_places(&id, &vec![&t.env, 1u32, 2u32], &vec![&t.env, a.clone(), b.clone()]);
    t.claim_all(id);
    assert_eq!(t.bal(&a), 5 * UNIT + net(200));
    assert_eq!(t.bal(&b), 5 * UNIT + net(100));
    assert_eq!(t.bal(&t.sponsor), 300 * UNIT + net(400));
    assert_eq!(t.lonca.wins(&a), vec![&t.env, Win { bounty: id, rank: 2, amount: net(200) }]);
    // Each entry is paid once.
    assert_eq!(t.lonca.try_claim(&id, &a), Err(Ok(Error::Claimed.into())));
}

/// The network caps a transaction's events at 16 KB. Award and settle must stay under it at
/// the limits: three places won by five-person teams, and forty entries splitting a settle.
#[test]
fn payouts_fit_the_network_limits_at_full_size() {
    let t = setup();
    let id = t.open(&[100, 90, 80], true);
    let mut leads = Vec::new(&t.env);
    for _ in 0..3 {
        let lead = t.hunter();
        let mut team = vec![&t.env, Share { to: lead.clone(), bps: 6_000 }];
        for _ in 0..4 {
            team.push_back(Share { to: Address::generate(&t.env), bps: 1_000 });
        }
        t.lonca.submit(&id, &lead, &BytesN::from_array(&t.env, &[1; 32]), &false, &team);
        leads.push_back(lead);
    }
    for _ in 0..37 {
        let h = t.hunter();
        t.submit(id, &h, false);
    }
    t.at(DEADLINE);
    t.lonca.award(&id, &leads);
    t.claim_all(id);
    assert_eq!(t.bal(&t.lonca.address), 0);

    let t = setup();
    let id = t.open(&[100, 90, 80], true);
    for _ in 0..MAX_SUBMISSIONS {
        let h = t.hunter();
        t.submit(id, &h, false);
    }
    t.at(DEADLINE + WINDOW);
    t.lonca.settle(&id);
    t.claim_all(id);
    assert!(t.bal(&t.lonca.address) < 40);
}
