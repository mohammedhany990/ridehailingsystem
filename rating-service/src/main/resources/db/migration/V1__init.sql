create table ratings (score integer not null, created_at timestamp(6) with time zone not null, id uuid not null, ratee_id uuid not null, rater_id uuid not null, ride_id uuid not null, comment varchar(500), ratee_type varchar(255) not null check (ratee_type in ('RIDER','DRIVER')), rater_type varchar(255) not null check (rater_type in ('RIDER','DRIVER')), primary key (id), constraint uk_rating_ride_rater unique (ride_id, rater_id));
create index idx_rating_ride_id on ratings (ride_id);
create index idx_rating_ratee_id on ratings (ratee_id);
create index idx_rating_rater_id on ratings (rater_id);
