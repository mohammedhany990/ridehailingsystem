alter table rides add column estimated_fare numeric(10,2);
alter table rides add column distance_km double precision;
alter table ride_dispatch_offers drop constraint if exists ride_dispatch_offers_status_check;
alter table ride_dispatch_offers add constraint ride_dispatch_offers_status_check check (status in ('PENDING','WON','LOST','EXPIRED','DECLINED'));
