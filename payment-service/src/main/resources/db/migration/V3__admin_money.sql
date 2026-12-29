create table app_settings (
    setting_key varchar(64) primary key,
    setting_value varchar(255) not null,
    updated_at timestamp with time zone not null
);

insert into app_settings (setting_key, setting_value, updated_at)
values ('commission_percent', '20', now());

create table driver_payouts (
    id uuid primary key,
    driver_id uuid not null,
    period_start timestamp with time zone not null,
    period_end timestamp with time zone not null,
    gross_amount numeric(12,2) not null,
    commission_amount numeric(12,2) not null,
    net_amount numeric(12,2) not null,
    ride_count bigint not null,
    currency varchar(3) not null,
    marked_by uuid not null,
    marked_by_email varchar(255) not null,
    marked_at timestamp with time zone not null,
    constraint uq_payout_period unique (driver_id, period_start, period_end)
);

create table admin_audit (
    id uuid primary key,
    actor_id uuid not null,
    actor_email varchar(255) not null,
    actor_role varchar(32) not null,
    action varchar(64) not null,
    target_type varchar(32) not null,
    target_id varchar(64) not null,
    reason varchar(500) not null,
    details varchar(1000),
    created_at timestamp with time zone not null
);

create index idx_payment_admin_audit_target on admin_audit (target_type, target_id);
create index idx_payment_admin_audit_created on admin_audit (created_at);
