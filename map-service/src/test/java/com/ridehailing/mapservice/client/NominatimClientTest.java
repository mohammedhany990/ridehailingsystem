package com.ridehailing.mapservice.client;

import com.ridehailing.mapservice.dto.PlaceResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.hamcrest.Matchers.containsString;

class NominatimClientTest {

    private MockRestServiceServer server;
    private NominatimClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = new NominatimClient(builder.build());
        ReflectionTestUtils.setField(client, "nominatimBaseUrl", "https://nominatim.test");
        ReflectionTestUtils.setField(client, "userAgent", "test-agent");
    }

    @Test
    void mapsNominatimJsonToPlaceResults() {
        String body = "["
                + "{\"display_name\":\"Tahrir Square, Cairo, Egypt\",\"lat\":\"30.0444\",\"lon\":\"31.2357\",\"name\":\"Tahrir Square\"},"
                + "{\"display_name\":\"Broken\",\"lat\":\"not-a-number\",\"lon\":\"31.0\",\"name\":\"x\"}"
                + "]";
        server.expect(requestTo(containsString("/search")))
                .andRespond(withSuccess(body, MediaType.APPLICATION_JSON));

        List<PlaceResult> results = client.search("tahrir", 5);

        assertThat(results).hasSize(1);
        PlaceResult place = results.get(0);
        assertThat(place.getName()).isEqualTo("Tahrir Square");
        assertThat(place.getLat()).isEqualTo(30.0444);
        assertThat(place.getLng()).isEqualTo(31.2357);
        assertThat(place.getDisplayName()).contains("Cairo");
        server.verify();
    }

    @Test
    void emptyArrayYieldsNoResults() {
        server.expect(requestTo(containsString("/search")))
                .andRespond(withSuccess("[]", MediaType.APPLICATION_JSON));

        assertThat(client.search("nowhere", 5)).isEmpty();
        server.verify();
    }
}
