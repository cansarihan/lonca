//! Lonca — bounty escrow and payout rules for Stellar.
//!
//! Invariants this contract enforces:
//! 1. A bounty cannot exist unless its prize is locked: `create_bounty` deploys a
//!    Trustless Work multi-release escrow from a pinned Wasm hash and funds it from
//!    the sponsor in the same transaction.
//! 2. Every role on that escrow (approver, service provider, release signer, dispute
//!    resolver, platform, milestone receiver) is this contract, so the prize only moves
//!    through the rules below — not by the sponsor, not by the platform.
//! 3. The sponsor picks winners after the deadline. If they have not by the end of the
//!    judging window, anyone can settle: the prize is split equally between the
//!    submissions the sponsor did not reject, or returned to the sponsor if there are none.
//!    Bonds and equal shares are paid per entry by `claim`, which anyone can call, so no
//!    payout ever needs a transaction too large for the network.
//! 4. Each submission records a hash and the ledger time it landed (priority proof for
//!    bug reports) and posts a refundable bond, forfeited to the treasury only if the
//!    sponsor rejects it as spam and the rejection stands.
//! 5. A rejected entrant can appeal once to a neutral arbiter. No award can happen while
//!    an appeal is open; one still open when the judging window ends lets the rejection
//!    stand, so an absent arbiter can never lock the prize.
//! 6. A prize may be set in a local currency: the contract reads Reflector's forex feed
//!    on chain and locks the USDC equivalent, refusing prices older than the configured age.
//! 7. A team entry names its members and shares up front; a prize it wins is split by
//!    those shares in the same call.
//! 8. An entrant may withdraw before the deadline and gets the bond back, unless the entry
//!    was marked as spam. A sponsor may move the deadline later only while nobody has entered,
//!    so nobody's entry ever faces rules that changed after they entered.
//! 9. Every win is also a non-transferable badge: this contract answers SEP-41 reads
//!    (name, symbol, decimals, balance) so wallets can show it, and refuses transfers.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, ContractExecutable, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, BytesN, Env, String, Symbol, Vec,
};

/// Reflector's SEP-40 oracle interface, the parts Lonca reads.
pub mod reflector {
    use soroban_sdk::{contractclient, contracttype, Address, Env, Symbol};

    #[contracttype]
    #[derive(Clone, Debug, Eq, PartialEq)]
    pub enum Asset {
        Stellar(Address),
        Other(Symbol),
    }

    #[contracttype]
    #[derive(Clone, Debug, Eq, PartialEq)]
    pub struct PriceData {
        pub price: i128,
        pub timestamp: u64,
    }

    #[contractclient(name = "OracleClient")]
    pub trait Oracle {
        fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
        fn decimals(env: Env) -> u32;
    }
}

mod tw {
    soroban_sdk::contractimport!(file = "vendor/tw_escrow.wasm");
}

/// Most submissions one bounty accepts: settling refunds every bond in one transaction,
/// so this bounds that transaction's cost.
pub const MAX_SUBMISSIONS: u32 = 40;
/// Releasing a milestone emits large Trustless Work events; three fit in one transaction's
/// event budget with room to spare, four do not.
pub const MAX_PRIZES: u32 = 3;
pub const MAX_TEAM: u32 = 5;
const BPS: u32 = 10_000;

const TTL_THRESHOLD: u32 = 17_280 * 30; // ~30 days of ledgers
const TTL_EXTEND: u32 = 17_280 * 120; // ~120 days

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NotFound = 1,
    BadPrizes = 2,
    BadDeadline = 3,
    Closed = 4,
    AlreadySubmitted = 5,
    TooManySubmissions = 6,
    AgentsNotAllowed = 7,
    SponsorCannotSubmit = 8,
    NotSubmitted = 9,
    TooEarly = 10,
    BadWinners = 11,
    Settled = 12,
    NoPrice = 13,
    StalePrice = 14,
    NotRejected = 15,
    AlreadyAppealed = 16,
    DisputeOpen = 17,
    NotDisputed = 18,
    BadTeam = 19,
    NonTransferable = 20,
    CannotWithdraw = 21,
    HasEntries = 22,
    Claimed = 23,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    pub token: Address,
    pub tw_wasm: BytesN<32>,
    pub tw_fee: Address,
    pub treasury: Address,
    pub bond: i128,
    pub judge_window: u64,
    /// Rules on appeals against a rejection.
    pub arbiter: Address,
    /// Reflector forex oracle (base USD).
    pub oracle: Address,
    /// Oldest oracle price, in seconds, a local-currency prize may be priced from.
    pub max_price_age: u64,
}

/// A prize set in a local currency and the Reflector price it was locked at.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FiatQuote {
    pub currency: Symbol,
    /// The prizes as the sponsor set them, in the currency's units (7 decimals).
    pub local: Vec<i128>,
    /// USD per unit, scaled by 10^decimals.
    pub price: i128,
    pub decimals: u32,
    pub at: u64,
}

/// One member of a team entry and their share of any prize it wins.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Share {
    pub to: Address,
    /// Basis points; a team's shares add up to 10,000.
    pub bps: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Kind {
    Content = 0,
    Design = 1,
    Code = 2,
    Bug = 3,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Status {
    Open = 0,
    Awarded = 1,
    Settled = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Bounty {
    pub sponsor: Address,
    pub escrow: Address,
    pub kind: Kind,
    pub title: String,
    /// Hash of the off-chain brief (description, requirements), so it cannot be edited silently.
    pub brief: BytesN<32>,
    pub prizes: Vec<i128>,
    pub deadline: u64,
    pub judge_end: u64,
    pub allow_agents: bool,
    pub status: Status,
    pub submitters: Vec<Address>,
    /// True when the prize was set in a local currency; the quote is under `quote(id)`.
    pub fiat: bool,
    /// Appeals waiting for the arbiter.
    pub disputes: u32,
    /// After `settle`: each valid entry's equal share, collected with `claim`.
    pub share: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Submission {
    pub hash: BytesN<32>,
    pub at: u64,
    pub ledger: u32,
    pub agent: bool,
    pub rejected: bool,
    /// An appeal is waiting for the arbiter.
    pub disputed: bool,
    /// The entrant has used their one appeal.
    pub appealed: bool,
    /// Empty for a solo entry.
    pub team: Vec<Share>,
    /// The bond (and any settle share) has been paid out by `claim`.
    pub claimed: bool,
    /// Set by `award`: the place won (1-based, 0 for none) and what it pays, collected with `claim`.
    pub rank: u32,
    pub prize: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Win {
    pub bounty: u64,
    /// 1-based prize rank; 0 means an equal share from a settled bounty.
    pub rank: u32,
    pub amount: i128,
}

#[contracttype]
enum Key {
    Config,
    NextId,
    Bounty(u64),
    Sub(u64, Address),
    Wins(Address),
    Quote(u64),
}

#[contractevent(topics = ["lonca", "created"])]
pub struct Created {
    #[topic]
    pub id: u64,
    pub sponsor: Address,
    pub escrow: Address,
    pub total: i128,
}

#[contractevent(topics = ["lonca", "submitted"])]
pub struct Submitted {
    #[topic]
    pub id: u64,
    pub submitter: Address,
    pub hash: BytesN<32>,
    pub agent: bool,
}

#[contractevent(topics = ["lonca", "rejected"])]
pub struct Rejected {
    #[topic]
    pub id: u64,
    pub submitter: Address,
}

#[contractevent(topics = ["lonca", "disputed"])]
pub struct Disputed {
    #[topic]
    pub id: u64,
    pub submitter: Address,
}

#[contractevent(topics = ["lonca", "resolved"])]
pub struct Resolved {
    #[topic]
    pub id: u64,
    pub submitter: Address,
    pub overturned: bool,
}

#[contractevent(topics = ["lonca", "claimed"])]
pub struct Claimed {
    #[topic]
    pub id: u64,
    pub submitter: Address,
    /// The bond went to the treasury because the spam mark stood.
    pub forfeited: bool,
}

#[contractevent(topics = ["lonca", "withdrawn"])]
pub struct Withdrawn {
    #[topic]
    pub id: u64,
    pub submitter: Address,
}

#[contractevent(topics = ["lonca", "extended"])]
pub struct Extended {
    #[topic]
    pub id: u64,
    pub deadline: u64,
}

/// SEP-41 mint event for the winner badge.
#[contractevent(topics = ["mint"], data_format = "single-value")]
pub struct Mint {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["lonca", "paid"])]
pub struct Paid {
    #[topic]
    pub id: u64,
    pub to: Address,
    pub rank: u32,
    pub amount: i128,
}

#[contractevent(topics = ["lonca", "closed"])]
pub struct Closed {
    #[topic]
    pub id: u64,
    pub status: Status,
}

#[contract]
pub struct Lonca;

#[contractimpl]
impl Lonca {
    pub fn __constructor(env: Env, config: Config) {
        env.storage().instance().set(&Key::Config, &config);
    }

    /// Deploys and funds the prize escrow, then opens the bounty. The sponsor signs once.
    pub fn create_bounty(
        env: Env,
        sponsor: Address,
        kind: Kind,
        title: String,
        brief: BytesN<32>,
        prizes: Vec<i128>,
        deadline: u64,
        allow_agents: bool,
        currency: Option<Symbol>,
    ) -> u64 {
        sponsor.require_auth();
        let cfg = config(&env);
        if prizes.is_empty() || prizes.len() > MAX_PRIZES || prizes.iter().any(|p| p <= 0) {
            panic_with_error!(&env, Error::BadPrizes);
        }
        // A local-currency prize is converted here, at Reflector's price, never off chain.
        let (prizes, quote) = match currency {
            None => (prizes, None),
            Some(cur) => {
                let q = price(&env, &cfg, cur);
                let scale = 10i128.pow(q.decimals);
                let mut usdc = Vec::new(&env);
                for p in prizes.iter() {
                    let v = p * q.price / scale;
                    if v <= 0 {
                        panic_with_error!(&env, Error::BadPrizes);
                    }
                    usdc.push_back(v);
                }
                (usdc, Some(FiatQuote { local: prizes, ..q }))
            }
        };
        if deadline <= env.ledger().timestamp() {
            panic_with_error!(&env, Error::BadDeadline);
        }

        let id: u64 = env.storage().instance().get(&Key::NextId).unwrap_or(1);
        env.storage().instance().set(&Key::NextId, &(id + 1));

        let me = env.current_contract_address();
        let mut salt = [0u8; 32];
        salt[..8].copy_from_slice(&id.to_be_bytes());
        let escrow = env
            .deployer()
            .with_current_contract(BytesN::from_array(&env, &salt))
            .deploy_contract(ContractExecutable::Wasm(cfg.tw_wasm.clone()), ());

        let mut milestones = Vec::new(&env);
        let mut total: i128 = 0;
        for p in prizes.iter() {
            total += p;
            milestones.push_back(tw::Milestone {
                amount: p,
                description: String::from_str(&env, "prize"),
                evidence: String::from_str(&env, ""),
                flags: tw::Flags { approved: false, disputed: false, released: false, resolved: false },
                receiver: me.clone(),
                status: String::from_str(&env, "Pending"),
            });
        }
        let props = tw::Escrow {
            description: String::from_str(&env, "Lonca bounty prize pool"),
            engagement_id: String::from_str(&env, "lonca"),
            milestones,
            platform_fee: 0,
            receiver_memo: 0,
            roles: tw::Roles {
                approver: me.clone(),
                dispute_resolver: me.clone(),
                platform: me.clone(),
                release_signer: me.clone(),
                service_provider: me.clone(),
            },
            title: title.clone(),
            trustline: tw::Trustline { address: cfg.token.clone() },
        };
        let esc = tw::Client::new(&env, &escrow);
        let stored = esc.initialize_escrow(&props);
        esc.fund_escrow(&sponsor, &stored, &total);

        let bounty = Bounty {
            sponsor: sponsor.clone(),
            escrow: escrow.clone(),
            kind,
            title,
            brief,
            prizes,
            deadline,
            judge_end: deadline + cfg.judge_window,
            allow_agents,
            status: Status::Open,
            submitters: Vec::new(&env),
            fiat: quote.is_some(),
            disputes: 0,
            share: 0,
        };
        save_bounty(&env, id, &bounty);
        if let Some(q) = quote {
            let key = Key::Quote(id);
            env.storage().persistent().set(&key, &q);
            bump(&env, &key);
        }
        Created { id, sponsor, escrow, total }.publish(&env);
        id
    }

    /// Records a submission's hash and landing time and takes the bond.
    pub fn submit(env: Env, id: u64, submitter: Address, hash: BytesN<32>, agent: bool, team: Vec<Share>) {
        submitter.require_auth();
        check_team(&env, &team);
        let cfg = config(&env);
        let mut b = bounty(&env, id);
        if b.status != Status::Open || env.ledger().timestamp() >= b.deadline {
            panic_with_error!(&env, Error::Closed);
        }
        if submitter == b.sponsor {
            panic_with_error!(&env, Error::SponsorCannotSubmit);
        }
        if agent && !b.allow_agents {
            panic_with_error!(&env, Error::AgentsNotAllowed);
        }
        let key = Key::Sub(id, submitter.clone());
        if env.storage().persistent().has(&key) {
            panic_with_error!(&env, Error::AlreadySubmitted);
        }
        if b.submitters.len() >= MAX_SUBMISSIONS {
            panic_with_error!(&env, Error::TooManySubmissions);
        }
        if cfg.bond > 0 {
            TokenClient::new(&env, &cfg.token).transfer(&submitter, &env.current_contract_address(), &cfg.bond);
        }
        let sub = Submission {
            hash: hash.clone(),
            at: env.ledger().timestamp(),
            ledger: env.ledger().sequence(),
            agent,
            rejected: false,
            disputed: false,
            appealed: false,
            team,
            claimed: false,
            rank: 0,
            prize: 0,
        };
        env.storage().persistent().set(&key, &sub);
        bump(&env, &key);
        b.submitters.push_back(submitter.clone());
        save_bounty(&env, id, &b);
        Submitted { id, submitter, hash, agent }.publish(&env);
    }

    /// After a bounty closes, pays one entry what it is owed: its bond back (or to the treasury
    /// if the spam mark stood), and its prize if it won a place, or its equal share on a settled bounty. Anyone may call it;
    /// the money only ever goes to the entrant, their team, or the treasury.
    pub fn claim(env: Env, id: u64, submitter: Address) {
        let cfg = config(&env);
        let b = bounty(&env, id);
        if b.status == Status::Open {
            panic_with_error!(&env, Error::TooEarly);
        }
        let key = Key::Sub(id, submitter.clone());
        let mut sub = submission(&env, id, &submitter).unwrap_or_else(|| panic_with_error!(&env, Error::NotSubmitted));
        if sub.claimed {
            panic_with_error!(&env, Error::Claimed);
        }
        sub.claimed = true;
        env.storage().persistent().set(&key, &sub);
        bump(&env, &key);
        transfer_out(&env, if sub.rejected { &cfg.treasury } else { &submitter }, cfg.bond);
        if sub.prize > 0 {
            pay_entry(&env, id, &submitter, sub.rank, sub.prize);
        } else if b.status == Status::Settled && !sub.rejected && b.share > 0 {
            pay_entry(&env, id, &submitter, 0, b.share);
        }
        Claimed { id, submitter, forfeited: sub.rejected }.publish(&env);
    }

    /// The entrant takes their entry back before the deadline and gets the bond back.
    /// An entry marked as spam stays, so spam can't dodge losing its bond.
    pub fn withdraw(env: Env, id: u64, submitter: Address) {
        submitter.require_auth();
        let cfg = config(&env);
        let mut b = bounty(&env, id);
        if b.status != Status::Open || env.ledger().timestamp() >= b.deadline {
            panic_with_error!(&env, Error::Closed);
        }
        let key = Key::Sub(id, submitter.clone());
        let sub: Submission = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic_with_error!(&env, Error::NotSubmitted));
        if sub.rejected || sub.disputed {
            panic_with_error!(&env, Error::CannotWithdraw);
        }
        env.storage().persistent().remove(&key);
        if let Some(i) = b.submitters.first_index_of(&submitter) {
            b.submitters.remove(i);
        }
        save_bounty(&env, id, &b);
        transfer_out(&env, &submitter, cfg.bond);
        Withdrawn { id, submitter }.publish(&env);
    }

    /// The sponsor moves the deadline later, at most 60 days out, while nobody has entered.
    /// The judging window moves with it.
    pub fn extend(env: Env, id: u64, deadline: u64) {
        let cfg = config(&env);
        let mut b = bounty(&env, id);
        b.sponsor.require_auth();
        if b.status != Status::Open {
            panic_with_error!(&env, Error::Settled);
        }
        if !b.submitters.is_empty() {
            panic_with_error!(&env, Error::HasEntries);
        }
        let now = env.ledger().timestamp();
        if deadline <= b.deadline || deadline <= now || deadline > now + 60 * 86_400 {
            panic_with_error!(&env, Error::BadDeadline);
        }
        b.deadline = deadline;
        b.judge_end = deadline + cfg.judge_window;
        save_bounty(&env, id, &b);
        Extended { id, deadline }.publish(&env);
    }

    /// Sponsor marks a submission as spam. If the rejection stands, its bond goes to the
    /// treasury when the bounty closes, not to the sponsor, so rejecting is never profitable.
    pub fn reject(env: Env, id: u64, submitter: Address) {
        let b = bounty(&env, id);
        b.sponsor.require_auth();
        if b.status != Status::Open {
            panic_with_error!(&env, Error::Settled);
        }
        let key = Key::Sub(id, submitter.clone());
        let mut sub: Submission = env
            .storage()
            .persistent()
            .get(&key)
            .unwrap_or_else(|| panic_with_error!(&env, Error::NotSubmitted));
        if sub.rejected {
            return;
        }
        sub.rejected = true;
        env.storage().persistent().set(&key, &sub);
        Rejected { id, submitter }.publish(&env);
    }

    /// A rejected entrant appeals, once, before the judging window ends.
    pub fn dispute(env: Env, id: u64, submitter: Address) {
        submitter.require_auth();
        let mut b = bounty(&env, id);
        if b.status != Status::Open || env.ledger().timestamp() >= b.judge_end {
            panic_with_error!(&env, Error::Settled);
        }
        let key = Key::Sub(id, submitter.clone());
        let mut sub = submission(&env, id, &submitter).unwrap_or_else(|| panic_with_error!(&env, Error::NotSubmitted));
        if !sub.rejected {
            panic_with_error!(&env, Error::NotRejected);
        }
        if sub.appealed {
            panic_with_error!(&env, Error::AlreadyAppealed);
        }
        sub.disputed = true;
        sub.appealed = true;
        env.storage().persistent().set(&key, &sub);
        b.disputes += 1;
        save_bounty(&env, id, &b);
        Disputed { id, submitter }.publish(&env);
    }

    /// The arbiter rules on an appeal. Overturning restores the entry: it can win and
    /// its bond comes back.
    pub fn resolve(env: Env, id: u64, submitter: Address, overturn: bool) {
        config(&env).arbiter.require_auth();
        let mut b = bounty(&env, id);
        if b.status != Status::Open {
            panic_with_error!(&env, Error::Settled);
        }
        let key = Key::Sub(id, submitter.clone());
        let mut sub = submission(&env, id, &submitter).unwrap_or_else(|| panic_with_error!(&env, Error::NotSubmitted));
        if !sub.disputed {
            panic_with_error!(&env, Error::NotDisputed);
        }
        sub.disputed = false;
        if overturn {
            sub.rejected = false;
        }
        env.storage().persistent().set(&key, &sub);
        b.disputes -= 1;
        save_bounty(&env, id, &b);
        Resolved { id, submitter, overturned: overturn }.publish(&env);
    }

    /// Sponsor picks winners in prize order. Unused prizes return to the sponsor.
    pub fn award(env: Env, id: u64, winners: Vec<Address>) {
        let mut places = Vec::new(&env);
        for i in 0..winners.len() {
            places.push_back(i);
        }
        award_at(&env, id, places, winners);
    }

    /// Like `award`, but each winner names the place they win, so places can be skipped:
    /// a bug bounty's tiers (critical, high, medium, low) pay only the tiers found.
    /// Places nobody wins return to the sponsor.
    pub fn award_places(env: Env, id: u64, places: Vec<u32>, winners: Vec<Address>) {
        award_at(&env, id, places, winners);
    }

    /// Anyone can call once the judging window has passed without an award.
    pub fn settle(env: Env, id: u64) {
        let mut b = bounty(&env, id);
        if b.status != Status::Open {
            panic_with_error!(&env, Error::Settled);
        }
        if env.ledger().timestamp() < b.judge_end {
            panic_with_error!(&env, Error::TooEarly);
        }
        // Appeals the arbiter never ruled on: the rejection stands.
        if b.disputes > 0 {
            for a in b.submitters.iter() {
                if let Some(mut s) = submission(&env, id, &a) {
                    if s.disputed {
                        s.disputed = false;
                        env.storage().persistent().set(&Key::Sub(id, a.clone()), &s);
                    }
                }
            }
            b.disputes = 0;
        }
        let mut valid = Vec::new(&env);
        for a in b.submitters.iter() {
            if let Some(s) = submission(&env, id, &a) {
                if !s.rejected {
                    valid.push_back(a);
                }
            }
        }
        let mut total: i128 = 0;
        for i in 0..b.prizes.len() {
            total += release(&env, &b, i);
        }
        if valid.is_empty() {
            transfer_out(&env, &b.sponsor, total);
        } else {
            // Shares are collected per entry with `claim`, so a bounty with many entries
            // never needs one transaction too large for the network to accept.
            let n = valid.len() as i128;
            b.share = total / n;
            let dust = total - b.share * n;
            if dust > 0 {
                transfer_out(&env, &b.sponsor, dust);
            }
        }
        b.status = Status::Settled;
        save_bounty(&env, id, &b);
        Closed { id, status: Status::Settled }.publish(&env);
    }

    pub fn bounty(env: Env, id: u64) -> Bounty {
        bounty(&env, id)
    }

    pub fn submission(env: Env, id: u64, submitter: Address) -> Option<Submission> {
        submission(&env, id, &submitter)
    }

    /// The local-currency quote a prize was locked at, if it was set in one.
    pub fn quote(env: Env, id: u64) -> Option<FiatQuote> {
        env.storage().persistent().get(&Key::Quote(id))
    }

    pub fn wins(env: Env, of: Address) -> Vec<Win> {
        env.storage().persistent().get(&Key::Wins(of)).unwrap_or(Vec::new(&env))
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn count(env: Env) -> u64 {
        env.storage().instance().get::<_, u64>(&Key::NextId).unwrap_or(1) - 1
    }

    // Winner badge: a SEP-41 read surface over the wins record, so a wallet that adds
    // this contract as a token shows how many bounties an address has won.

    pub fn name(env: Env) -> String {
        String::from_str(&env, "Lonca winner")
    }

    pub fn symbol(env: Env) -> String {
        String::from_str(&env, "LWIN")
    }

    pub fn decimals(_env: Env) -> u32 {
        0
    }

    pub fn balance(env: Env, id: Address) -> i128 {
        Self::wins(env, id).len() as i128
    }

    pub fn allowance(_env: Env, _from: Address, _spender: Address) -> i128 {
        0
    }

    pub fn transfer(env: Env, _from: Address, _to: Address, _amount: i128) {
        panic_with_error!(&env, Error::NonTransferable)
    }

    pub fn transfer_from(env: Env, _spender: Address, _from: Address, _to: Address, _amount: i128) {
        panic_with_error!(&env, Error::NonTransferable)
    }

    pub fn approve(env: Env, _from: Address, _spender: Address, _amount: i128, _expiration_ledger: u32) {
        panic_with_error!(&env, Error::NonTransferable)
    }

    pub fn burn(env: Env, _from: Address, _amount: i128) {
        panic_with_error!(&env, Error::NonTransferable)
    }

    pub fn burn_from(env: Env, _spender: Address, _from: Address, _amount: i128) {
        panic_with_error!(&env, Error::NonTransferable)
    }
}

/// Reflector's latest price for a currency, refused when missing or too old.
fn price(env: &Env, cfg: &Config, currency: Symbol) -> FiatQuote {
    let oracle = reflector::OracleClient::new(env, &cfg.oracle);
    let p = oracle
        .lastprice(&reflector::Asset::Other(currency.clone()))
        .unwrap_or_else(|| panic_with_error!(env, Error::NoPrice));
    let now = env.ledger().timestamp();
    if p.price <= 0 || p.timestamp > now + 60 || now - p.timestamp.min(now) > cfg.max_price_age {
        panic_with_error!(env, Error::StalePrice);
    }
    FiatQuote { currency, local: Vec::new(env), price: p.price, decimals: oracle.decimals(), at: p.timestamp }
}

fn check_team(env: &Env, team: &Vec<Share>) {
    if team.is_empty() {
        return;
    }
    if team.len() > MAX_TEAM {
        panic_with_error!(env, Error::BadTeam);
    }
    let mut sum: u32 = 0;
    for (i, s) in team.iter().enumerate() {
        if s.bps == 0 || s.bps > BPS {
            panic_with_error!(env, Error::BadTeam);
        }
        sum += s.bps;
        for t in team.iter().skip(i + 1) {
            if t.to == s.to {
                panic_with_error!(env, Error::BadTeam);
            }
        }
    }
    if sum != BPS {
        panic_with_error!(env, Error::BadTeam);
    }
}


fn config(env: &Env) -> Config {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
    env.storage().instance().get(&Key::Config).unwrap()
}

fn bounty(env: &Env, id: u64) -> Bounty {
    env.storage()
        .persistent()
        .get(&Key::Bounty(id))
        .unwrap_or_else(|| panic_with_error!(env, Error::NotFound))
}

fn save_bounty(env: &Env, id: u64, b: &Bounty) {
    let key = Key::Bounty(id);
    env.storage().persistent().set(&key, b);
    bump(env, &key);
}

fn submission(env: &Env, id: u64, who: &Address) -> Option<Submission> {
    env.storage().persistent().get(&Key::Sub(id, who.clone()))
}

fn bump(env: &Env, key: &Key) {
    env.storage().persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
}

/// Completes, approves and releases one prize milestone to this contract; returns what
/// arrived (the milestone amount less the Trustless Work protocol fee).
fn release(env: &Env, b: &Bounty, index: u32) -> i128 {
    let cfg = config(env);
    let me = env.current_contract_address();
    let esc = tw::Client::new(env, &b.escrow);
    let token = TokenClient::new(env, &cfg.token);
    let mut updates = Vec::new(env);
    updates.push_back(tw::MilestoneUpdate {
        evidence: None,
        index,
        status: String::from_str(env, "Completed"),
    });
    esc.change_milestone_status(&updates, &me);
    esc.approve_milestone(&index, &me);
    let before = token.balance(&me);
    esc.release_milestone_funds(&me, &cfg.tw_fee, &index);
    token.balance(&me) - before
}

fn transfer_out(env: &Env, to: &Address, amount: i128) {
    if amount > 0 {
        let cfg = config(env);
        TokenClient::new(env, &cfg.token).transfer(&env.current_contract_address(), to, &amount);
    }
}

/// Pays an entry's prize: to the entrant, or split by the team's shares.
fn pay_entry(env: &Env, id: u64, entrant: &Address, rank: u32, amount: i128) {
    let team = submission(env, id, entrant).map(|s| s.team).unwrap_or(Vec::new(env));
    if team.is_empty() {
        return pay(env, id, entrant, rank, amount);
    }
    let mut left = amount;
    for (i, s) in team.iter().enumerate() {
        let part = if i as u32 + 1 == team.len() { left } else { amount * s.bps as i128 / BPS as i128 };
        left -= part;
        pay(env, id, &s.to, rank, part);
    }
}

fn pay(env: &Env, id: u64, to: &Address, rank: u32, amount: i128) {
    transfer_out(env, to, amount);
    let key = Key::Wins(to.clone());
    let mut wins: Vec<Win> = env.storage().persistent().get(&key).unwrap_or(Vec::new(env));
    wins.push_back(Win { bounty: id, rank, amount });
    env.storage().persistent().set(&key, &wins);
    bump(env, &key);
    Paid { id, to: to.clone(), rank, amount }.publish(env);
    Mint { to: to.clone(), amount: 1 }.publish(env);
}

fn award_at(env: &Env, id: u64, places: Vec<u32>, winners: Vec<Address>) {
    let mut b = bounty(env, id);
    b.sponsor.require_auth();
    if b.status != Status::Open {
        panic_with_error!(env, Error::Settled);
    }
    if env.ledger().timestamp() < b.deadline {
        panic_with_error!(env, Error::TooEarly);
    }
    if b.disputes > 0 {
        panic_with_error!(env, Error::DisputeOpen);
    }
    if winners.is_empty() || winners.len() > b.prizes.len() || places.len() != winners.len() {
        panic_with_error!(env, Error::BadWinners);
    }
    for (i, w) in winners.iter().enumerate() {
        let place = places.get(i as u32).unwrap();
        if place >= b.prizes.len() {
            panic_with_error!(env, Error::BadWinners);
        }
        for (j, v) in winners.iter().enumerate().skip(i + 1) {
            if v == w || places.get(j as u32).unwrap() == place {
                panic_with_error!(env, Error::BadWinners);
            }
        }
        match submission(env, id, &w) {
            Some(s) if !s.rejected => {}
            _ => panic_with_error!(env, Error::BadWinners),
        }
    }

    // The escrow is emptied here; each winner is paid by `claim`, so a team prize split
    // five ways never makes this one transaction too large for the network.
    for i in 0..b.prizes.len() {
        let got = release(env, &b, i);
        match places.first_index_of(i) {
            Some(j) => {
                let w = winners.get(j).unwrap();
                let key = Key::Sub(id, w.clone());
                let mut sub = submission(env, id, &w).unwrap();
                sub.rank = i + 1;
                sub.prize = got;
                env.storage().persistent().set(&key, &sub);
                bump(env, &key);
            }
            None => transfer_out(env, &b.sponsor, got),
        }
    }
    b.status = Status::Awarded;
    save_bounty(env, id, &b);
    Closed { id, status: Status::Awarded }.publish(env);
}


#[cfg(test)]
mod test;
