alter table vehicles add column vehicle_type varchar(255) not null default 'STANDARD';
create index idx_vehicle_type on vehicles (vehicle_type);
