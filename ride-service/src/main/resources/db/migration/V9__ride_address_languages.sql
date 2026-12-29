alter table rides add column pickup_address_language varchar(8);
alter table rides add column dropoff_address_language varchar(8);

-- V8 stored one language for the whole ride. Carry it into both ends so no row is left with a
-- null language for a label it already has; a null language makes the label logic guess.
update rides
   set pickup_address_language = address_language
 where pickup_address_language is null
   and address_language is not null;

update rides
   set dropoff_address_language = address_language
 where dropoff_address_language is null
   and address_language is not null;
