alter table rides add column ended_early boolean default false not null;
alter table rides add column end_reason varchar(64);
alter table ride_event_outbox drop constraint if exists ride_event_outbox_status_check;
alter table ride_event_outbox add constraint ride_event_outbox_status_check check (status in ('PENDING','SENT','DEAD'));
