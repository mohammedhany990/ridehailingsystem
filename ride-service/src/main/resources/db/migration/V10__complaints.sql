CREATE TABLE ride_complaints (
    id UUID PRIMARY KEY,
    ride_id UUID NOT NULL,
    rider_id UUID NOT NULL,
    driver_id UUID,
    category VARCHAR(64) NOT NULL,
    body VARCHAR(1000) NOT NULL,
    status VARCHAR(32) NOT NULL,
    resolution VARCHAR(1000),
    resolved_by UUID,
    resolved_by_email VARCHAR(255),
    resolved_at timestamp with time zone,
    created_by UUID NOT NULL,
    created_by_email VARCHAR(255) NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE INDEX idx_complaints_ride ON ride_complaints (ride_id);
CREATE INDEX idx_complaints_status_created ON ride_complaints (status, created_at);
