-- Driver earnings breakdown.
-- payment_method, tip_amount and service_fee_amount are nullable with defaults so every
-- existing row and every existing code path keeps behaving exactly as before.
alter table payments add column payment_method varchar(16) default 'CARD';
alter table payments add column tip_amount numeric(10,2) default 0;
alter table payments add column service_fee_amount numeric(10,2) default 0;

update payments set payment_method = 'CARD' where payment_method is null;
update payments set tip_amount = 0 where tip_amount is null;
update payments set service_fee_amount = 0 where service_fee_amount is null;

create index if not exists idx_payments_driver_created_at on payments (driver_id, created_at);
