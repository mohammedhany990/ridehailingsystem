create table driver_profiles (current_lat float(53), current_lng float(53), rating float(53) not null, total_ratings integer not null, total_rides integer, created_at timestamp(6) not null, location_updated_at timestamp(6), id uuid not null, user_id uuid not null unique, license_number varchar(255) not null unique, status varchar(255) not null check (status in ('AVAILABLE','ON_RIDE','OFFLINE','BUSY')), primary key (id));
create table vehicles (year integer check ((year>=1980) and (year<=2100)), created_at timestamp(6) not null, updated_at timestamp(6), driver_profile_id uuid not null unique, id uuid not null, color varchar(255) not null, make varchar(255) not null, model varchar(255) not null, plate_number varchar(255) not null unique, primary key (id));
create index idx_driver_user_id on driver_profiles (user_id);
create index idx_driver_status on driver_profiles (status);
create index idx_vehicle_plate on vehicles (plate_number);
create index idx_vehicle_driver on vehicles (driver_profile_id);
alter table if exists vehicles add constraint FKs8ngaiq2g9cub526pcbyiyvce foreign key (driver_profile_id) references driver_profiles;
