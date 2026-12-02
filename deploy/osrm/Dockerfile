FROM alpine:3.20 AS data
ARG OSM_URL=https://download.geofabrik.de/africa/egypt-latest.osm.pbf
RUN wget -q -O /egypt.osm.pbf "$OSM_URL"

FROM osrm/osrm-backend:v5.25.0 AS build
COPY patch-profile.sh main-road-bias.lua /tmp/osrm/
RUN sh /tmp/osrm/patch-profile.sh /opt/car.lua /opt/car-main-roads.lua
COPY --from=data /egypt.osm.pbf /data/egypt.osm.pbf
RUN osrm-extract -p /opt/car-main-roads.lua /data/egypt.osm.pbf \
 && osrm-partition /data/egypt.osrm \
 && osrm-customize /data/egypt.osrm \
 && rm /data/egypt.osm.pbf

FROM osrm/osrm-backend:v5.25.0
COPY --from=build /data /data
EXPOSE 5000
CMD ["osrm-routed", "--algorithm", "mld", "/data/egypt.osrm"]
