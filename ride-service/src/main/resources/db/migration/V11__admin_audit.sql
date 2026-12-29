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

create index idx_admin_audit_target on admin_audit (target_type, target_id);
create index idx_admin_audit_created on admin_audit (created_at);
