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
//! 4. Each submission records a hash and the ledger time it landed (priority proof for
//!    bug reports) and posts a refundable bond, forfeited to the treasury only if the
//!    sponsor rejects it as spam.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, ContractExecutable, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, BytesN, Env, String, Vec,
};

mod tw {
    soroban_sdk::contractimport!(file = "vendor/tw_escrow.wasm");
}

/// Most submissions one bounty accepts: settling refunds every bond in one transaction,
/// so this bounds that transaction's cost.
pub const MAX_SUBMISSIONS: u32 = 40;
pub const MAX_PRIZES: u32 = 5;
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
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Submission {
    pub hash: BytesN<32>,
    pub at: u64,
    pub ledger: u32,
    pub agent: bool,
    pub rejected: bool,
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
    ) -> u64 {
        sponsor.require_auth();
        let cfg = config(&env);
        if prizes.is_empty() || prizes.len() > MAX_PRIZES || prizes.iter().any(|p| p <= 0) {
            panic_with_error!(&env, Error::BadPrizes);
        }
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
        };
        save_bounty(&env, id, &bounty);
        Created { id, sponsor, escrow, total }.publish(&env);
        id
    }

    /// Records a submission's hash and landing time and takes the bond.
    pub fn submit(env: Env, id: u64, submitter: Address, hash: BytesN<32>, agent: bool) {
        submitter.require_auth();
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
        };
        env.storage().persistent().set(&key, &sub);
        bump(&env, &key);
        b.submitters.push_back(submitter.clone());
        save_bounty(&env, id, &b);
        Submitted { id, submitter, hash, agent }.publish(&env);
    }

    /// Sponsor marks a submission as spam; its bond goes to the treasury, not the sponsor,
    /// so rejecting is never profitable.
    pub fn reject(env: Env, id: u64, submitter: Address) {
        let cfg = config(&env);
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
        if cfg.bond > 0 {
            TokenClient::new(&env, &cfg.token).transfer(&env.current_contract_address(), &cfg.treasury, &cfg.bond);
        }
        Rejected { id, submitter }.publish(&env);
    }

    /// Sponsor picks winners in prize order. Unused prizes return to the sponsor.
    pub fn award(env: Env, id: u64, winners: Vec<Address>) {
        let mut b = bounty(&env, id);
        b.sponsor.require_auth();
        if b.status != Status::Open {
            panic_with_error!(&env, Error::Settled);
        }
        if env.ledger().timestamp() < b.deadline {
            panic_with_error!(&env, Error::TooEarly);
        }
        if winners.is_empty() || winners.len() > b.prizes.len() {
            panic_with_error!(&env, Error::BadWinners);
        }
        for (i, w) in winners.iter().enumerate() {
            for v in winners.iter().skip(i + 1) {
                if v == w {
                    panic_with_error!(&env, Error::BadWinners);
                }
            }
            match submission(&env, id, &w) {
                Some(s) if !s.rejected => {}
                _ => panic_with_error!(&env, Error::BadWinners),
            }
        }

        for i in 0..b.prizes.len() {
            let got = release(&env, &b, i);
            if let Some(w) = winners.get(i) {
                pay(&env, id, &w, i + 1, got);
            } else {
                transfer_out(&env, &b.sponsor, got);
            }
        }
        refund_bonds(&env, id, &b);
        b.status = Status::Awarded;
        save_bounty(&env, id, &b);
        Closed { id, status: Status::Awarded }.publish(&env);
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
            let n = valid.len() as i128;
            let share = total / n;
            let dust = total - share * n;
            for a in valid.iter() {
                pay(&env, id, &a, 0, share);
            }
            if dust > 0 {
                transfer_out(&env, &b.sponsor, dust);
            }
        }
        refund_bonds(&env, id, &b);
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

    pub fn wins(env: Env, of: Address) -> Vec<Win> {
        env.storage().persistent().get(&Key::Wins(of)).unwrap_or(Vec::new(&env))
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn count(env: Env) -> u64 {
        env.storage().instance().get::<_, u64>(&Key::NextId).unwrap_or(1) - 1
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

fn pay(env: &Env, id: u64, to: &Address, rank: u32, amount: i128) {
    transfer_out(env, to, amount);
    let key = Key::Wins(to.clone());
    let mut wins: Vec<Win> = env.storage().persistent().get(&key).unwrap_or(Vec::new(env));
    wins.push_back(Win { bounty: id, rank, amount });
    env.storage().persistent().set(&key, &wins);
    bump(env, &key);
    Paid { id, to: to.clone(), rank, amount }.publish(env);
}

fn refund_bonds(env: &Env, id: u64, b: &Bounty) {
    let bond = config(env).bond;
    for a in b.submitters.iter() {
        if let Some(s) = submission(env, id, &a) {
            if !s.rejected {
                transfer_out(env, &a, bond);
            }
        }
    }
}

#[cfg(test)]
mod test;
