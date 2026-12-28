-- Online sessions: when a driver was online, so the earnings page can show real online time
-- instead of guessing it from trip duration.
-- Purely additive: nothing reads this table except the internal online-minutes endpoint.
create table driver_online_sessions (
    id uuid not null,
    driver_id uuid not null,
    started_at timestamp(6) with time zone not null,
    ended_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone not null,
    primary key (id)
);

create index idx_driver_online_sessions_driver on driver_online_sessions (driver_id, started_at);

-- At most one open session per driver.
create unique index uq_driver_online_sessions_open
    on driver_online_sessions (driver_id)
    where ended_at is null;
