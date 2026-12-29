package com.ridehailing.paymentservice.service;

import com.ridehailing.paymentservice.client.DriverOnlineClient;
import com.ridehailing.paymentservice.client.PlaceLabelClient;
import com.ridehailing.paymentservice.client.RideEarningsClient;
import com.ridehailing.paymentservice.dto.earnings.EarningsDay;
import com.ridehailing.paymentservice.dto.earnings.EarningsMonth;
import com.ridehailing.paymentservice.dto.earnings.EarningsSummaryResponse;
import com.ridehailing.paymentservice.dto.earnings.EarningsTripsResponse;
import com.ridehailing.paymentservice.entity.Payment;
import com.ridehailing.paymentservice.entity.PaymentStatus;
import com.ridehailing.paymentservice.repository.PaymentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

/**
 * The earnings page is only trustworthy if its three levels agree. These tests pin the
 * invariants the screen depends on: totals equal the months, months equal their days, and a
 * driver with nothing on the clock still gets a sane page instead of a division by zero.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class EarningsServiceTest {

    private static final UUID DRIVER = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final LocalDate FROM = LocalDate.of(2026, 11, 15);
    private static final LocalDate TO = LocalDate.of(2026, 12, 28);

    @Mock private PaymentRepository paymentRepository;
    @Mock private RideEarningsClient rideEarningsClient;
    @Mock private DriverOnlineClient driverOnlineClient;
    @Mock private PlaceLabelClient placeLabelClient;

    private EarningsService service;

    @BeforeEach
    void setUp() {
        service = new EarningsService(paymentRepository, rideEarningsClient, driverOnlineClient, placeLabelClient);
        ReflectionTestUtils.setField(service, "timeZone", "Africa/Cairo");
        ReflectionTestUtils.setField(service, "defaultCurrency", "EGP");
        ReflectionTestUtils.setField(service, "maxRangeDays", 366);
        ReflectionTestUtils.setField(service, "payoutWeekday", "MONDAY");
        ReflectionTestUtils.setField(service, "payoutHour", 10);
        ReflectionTestUtils.setField(service, "payoutTimeZone", "Africa/Cairo");
    }

    @Test
    void totalsEqualTheSumOfMonthsAndMonthsEqualTheSumOfTheirDays() {
        UUID rideA = UUID.randomUUID();
        UUID rideB = UUID.randomUUID();
        UUID rideC = UUID.randomUUID();
        UUID rideD = UUID.randomUUID();

        when(rideEarningsClient.trips(DRIVER, FROM, TO)).thenReturn(List.of(
                fact(rideA, "COMPLETED", at(2026, 11, 20, 18, 30), null),
                fact(rideB, "COMPLETED", at(2026, 12, 1, 9, 15), null),
                fact(rideC, "COMPLETED", at(2026, 12, 1, 21, 5), null),
                fact(rideD, "COMPLETED", at(2026, 12, 27, 14, 0), null)));
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any())).thenReturn(List.of(
                payment(rideA, "40.00", "5.00", "4.00", "CARD", at(2026, 11, 20, 18, 45)),
                payment(rideB, "25.50", "0.00", "2.55", "CARD", at(2026, 12, 1, 9, 40)),
                payment(rideC, "60.00", "0.00", "6.00", "CASH", at(2026, 12, 1, 21, 30)),
                payment(rideD, "18.00", "2.00", "1.80", "CARD", at(2026, 12, 27, 14, 20))));
        when(driverOnlineClient.onlineMinutes(DRIVER, FROM, TO)).thenReturn(600L);

        EarningsSummaryResponse summary = service.summary(DRIVER, FROM, TO);

        assertEquals(4, summary.totals().trips());

        long monthTrips = summary.months().stream().mapToLong(EarningsMonth::trips).sum();
        assertEquals(summary.totals().trips(), monthTrips);

        BigDecimal monthGross = summary.months().stream()
                .map(EarningsMonth::grossEarnings).reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal monthNet = summary.months().stream()
                .map(EarningsMonth::netEarnings).reduce(BigDecimal.ZERO, BigDecimal::add);
        assertEquals(0, monthGross.compareTo(summary.totals().grossEarnings()));
        assertEquals(0, monthNet.compareTo(summary.totals().netEarnings()));

        for (EarningsMonth month : summary.months()) {
            long dayTrips = month.days().stream().mapToLong(EarningsDay::trips).sum();
            BigDecimal dayGross = month.days().stream()
                    .map(EarningsDay::grossEarnings).reduce(BigDecimal.ZERO, BigDecimal::add);
            BigDecimal dayNet = month.days().stream()
                    .map(EarningsDay::netEarnings).reduce(BigDecimal.ZERO, BigDecimal::add);
            assertEquals(month.trips(), dayTrips, "month " + month.key() + " trips must equal its days");
            assertEquals(0, dayGross.compareTo(month.grossEarnings()),
                    "month " + month.key() + " gross must equal its days");
            assertEquals(0, dayNet.compareTo(month.netEarnings()),
                    "month " + month.key() + " net must equal its days");
        }

        BigDecimal expectedGross = new BigDecimal("143.50");
        assertEquals(0, expectedGross.compareTo(summary.totals().grossEarnings()));
        // 40 + 5 + 25.50 + 60 + 18 + 2 = 150.50 collected, 14.35 of commission taken.
        assertEquals(0, new BigDecimal("136.15").compareTo(summary.totals().netEarnings()));
        assertEquals(0, new BigDecimal("150.50").compareTo(summary.totals().cardCollected().add(summary.totals().cashCollected())));
        assertEquals(0, new BigDecimal("60.00").compareTo(summary.totals().cashCollected()));
        assertEquals(0, new BigDecimal("90.50").compareTo(summary.totals().cardCollected()));
        assertEquals(0, summary.totals().grossEarnings()
                .add(summary.totals().tips())
                .add(summary.totals().bonuses())
                .subtract(summary.totals().serviceFee())
                .compareTo(summary.totals().netEarnings()));
        assertEquals(0, summary.totals().netEarnings()
                .subtract(summary.totals().cashCollected())
                .compareTo(summary.totals().owedToDriver()));
        assertEquals(600L, summary.totals().onlineMinutes());
        assertEquals("EGP", summary.currency());
        assertNotNull(summary.nextPayoutAt());
    }

    @Test
    void aSingleTripStillProducesAWholePageWithRealAverages() {
        UUID ride = UUID.randomUUID();
        LocalDate day = LocalDate.of(2026, 12, 28);
        when(rideEarningsClient.trips(DRIVER, day, day))
                .thenReturn(List.of(fact(ride, "COMPLETED", at(2026, 12, 28, 20, 0), null)));
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any()))
                .thenReturn(List.of(payment(ride, "45.00", "0.00", "0.00", "CARD", at(2026, 12, 28, 20, 20))));
        when(driverOnlineClient.onlineMinutes(DRIVER, day, day)).thenReturn(90L);

        EarningsSummaryResponse summary = service.summary(DRIVER, day, day);

        assertEquals(1, summary.totals().trips());
        assertEquals(1, summary.months().size());
        assertEquals(1, summary.months().get(0).days().size());
        assertEquals(1, summary.months().get(0).days().get(0).trips());
        assertEquals(0, new BigDecimal("45.00").compareTo(summary.totals().averagePerTrip()));
        // 45.00 net over 1.5 hours online.
        assertEquals(0, new BigDecimal("30.00").compareTo(summary.totals().averagePerHour()));
        assertEquals(0, new BigDecimal("45.00").compareTo(summary.totals().owedToDriver()));
        assertEquals("2026-12-28", summary.period().from());
        assertEquals("2026-12-28", summary.period().to());
    }

    @Test
    void aDriverWithNoTripsAtAllGetsZeroesInsteadOfADivisionByZero() {
        LocalDate day = LocalDate.of(2026, 12, 28);
        when(rideEarningsClient.trips(DRIVER, day, day)).thenReturn(List.of());
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any())).thenReturn(List.of());
        when(driverOnlineClient.onlineMinutes(DRIVER, day, day)).thenReturn(0L);

        EarningsSummaryResponse summary = service.summary(DRIVER, day, day);

        assertEquals(0, summary.totals().trips());
        assertEquals(0, BigDecimal.ZERO.compareTo(summary.totals().grossEarnings()));
        assertEquals(0, BigDecimal.ZERO.compareTo(summary.totals().netEarnings()));
        assertEquals(0, BigDecimal.ZERO.compareTo(summary.totals().owedToDriver()));
        assertNull(summary.totals().averagePerTrip());
        assertNull(summary.totals().averagePerHour());
        assertEquals(1, summary.months().size());
        assertEquals(1, summary.months().get(0).days().size());
        assertEquals(0, summary.months().get(0).days().get(0).trips());
        assertEquals("EGP", summary.currency());
        // A client reads the zone and the date from the response, so they are there even when
        // there is nothing to report: an empty period is a page, not an error.
        assertEquals("Africa/Cairo", summary.timeZone());
        assertNotNull(summary.asOf());
        LocalDate.parse(summary.asOf());
    }

    @Test
    void cancelledTripsCountOnlyWhenTheDriverWasTheOneWhoCancelled() {
        LocalDate day = LocalDate.of(2026, 12, 28);
        when(rideEarningsClient.trips(DRIVER, day, day)).thenReturn(List.of(
                fact(UUID.randomUUID(), "CANCELLED", at(2026, 12, 28, 10, 0), "DRIVER"),
                fact(UUID.randomUUID(), "CANCELLED", at(2026, 12, 28, 11, 0), "RIDER"),
                fact(UUID.randomUUID(), "CANCELLED", at(2026, 12, 28, 12, 0), "SYSTEM")));
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any())).thenReturn(List.of());
        when(driverOnlineClient.onlineMinutes(DRIVER, day, day)).thenReturn(0L);

        EarningsSummaryResponse summary = service.summary(DRIVER, day, day);

        assertEquals(1, summary.totals().cancelledTrips());
        assertEquals(0, summary.totals().trips());
    }

    @Test
    void aCompletedTripThatWasNeverPaidIsNotEarnings() {
        UUID paidRide = UUID.randomUUID();
        UUID unpaidRide = UUID.randomUUID();
        LocalDate day = LocalDate.of(2026, 12, 28);
        when(rideEarningsClient.trips(DRIVER, day, day)).thenReturn(List.of(
                fact(paidRide, "COMPLETED", at(2026, 12, 28, 9, 0), null),
                fact(unpaidRide, "COMPLETED", at(2026, 12, 28, 10, 0), null)));
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any()))
                .thenReturn(List.of(payment(paidRide, "30.00", "0.00", "0.00", "CARD", at(2026, 12, 28, 9, 20))));
        when(driverOnlineClient.onlineMinutes(DRIVER, day, day)).thenReturn(60L);

        EarningsSummaryResponse summary = service.summary(DRIVER, day, day);

        assertEquals(1, summary.totals().trips());
        assertEquals(0, new BigDecimal("30.00").compareTo(summary.totals().grossEarnings()));
    }

    @Test
    void tripsAreNewestFirstPagedAndFallBackToCoordinatesWhenNoPlaceNameIsKnown() {
        UUID older = UUID.randomUUID();
        UUID newer = UUID.randomUUID();
        LocalDate day = LocalDate.of(2026, 12, 28);
        when(rideEarningsClient.trips(DRIVER, day, day)).thenReturn(List.of(
                fact(older, "COMPLETED", at(2026, 12, 28, 8, 0), null),
                fact(newer, "COMPLETED", at(2026, 12, 28, 22, 0), null)));
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any())).thenReturn(List.of(
                payment(older, "20.00", "0.00", "0.00", "CARD", at(2026, 12, 28, 8, 30)),
                payment(newer, "35.00", "0.00", "0.00", "CASH", at(2026, 12, 28, 22, 30))));
        when(placeLabelClient.resolve(anyList())).thenReturn(Map.of());

        EarningsTripsResponse trips = service.trips(DRIVER, day, day, 0, 1);

        assertEquals(2, trips.total());
        assertEquals(1, trips.items().size());
        assertEquals(newer, trips.items().get(0).id());
        assertEquals("CASH", trips.items().get(0).paymentMethod());
        assertNull(trips.items().get(0).fromLabel());
        assertNull(trips.items().get(0).toLabel());
        // The coordinates travel with the label so the client can re-label the route itself.
        assertEquals(30.0, trips.items().get(0).pickupLat());
        assertEquals(31.0, trips.items().get(0).pickupLng());
        assertEquals(30.1, trips.items().get(0).dropoffLat());
        assertEquals(31.1, trips.items().get(0).dropoffLng());
        assertNotNull(trips.items().get(0).startedAt());
        assertEquals(25L, trips.items().get(0).durationMin());
    }

    @Test
    void theRidersOwnAddressLabelsTheTripInsteadOfItsCoordinates() {
        UUID ride = UUID.randomUUID();
        LocalDate day = LocalDate.of(2026, 12, 28);
        when(rideEarningsClient.trips(DRIVER, day, day)).thenReturn(List.of(
                factWithAddress(ride, "COMPLETED", at(2026, 12, 28, 9, 0), null,
                        "شارع الجامع، كفر طحا", "ميدان شبرا الخيمة")));
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any())).thenReturn(List.of(
                payment(ride, "40.00", "0.00", "0.00", "CARD", at(2026, 12, 28, 9, 5))));
        when(placeLabelClient.resolve(anyList())).thenReturn(Map.of());

        EarningsTripsResponse trips = service.trips(DRIVER, day, day, 0, 20);

        assertEquals("شارع الجامع، كفر طحا", trips.items().get(0).fromLabel());
        assertEquals("ميدان شبرا الخيمة", trips.items().get(0).toLabel());
    }

    @Test
    void asOfIsTheEarningsZoneDateEvenWhenTheServerClockSitsInUtc() {
        // 22:30 UTC on 28 Dec is already 00:30 on 29 Dec in Cairo. A page that defaulted to the
        // server's own date would ask for the 28th and show a paid trip as missing.
        java.time.Clock utcClock = java.time.Clock.fixed(
                Instant.parse("2026-12-28T22:30:00Z"), java.time.ZoneOffset.UTC);
        service.useClock(utcClock);
        LocalDate day = LocalDate.of(2026, 12, 29);
        when(rideEarningsClient.trips(DRIVER, day, day)).thenReturn(List.of());
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any())).thenReturn(List.of());
        when(driverOnlineClient.onlineMinutes(DRIVER, day, day)).thenReturn(0L);

        EarningsSummaryResponse summary = service.summary(DRIVER, day, day);

        assertEquals("Africa/Cairo", summary.timeZone());
        assertEquals("2026-12-29", summary.asOf());
        assertEquals("2026-12-28", utcClock.instant().atZone(java.time.ZoneOffset.UTC).toLocalDate().toString());
    }

    @Test
    void theDefaultPeriodEndsTodayInTheEarningsZoneNotOnTheServer() {
        java.time.Clock utcClock = java.time.Clock.fixed(
                Instant.parse("2026-12-28T22:30:00Z"), java.time.ZoneOffset.UTC);
        service.useClock(utcClock);
        LocalDate cairoToday = LocalDate.of(2026, 12, 29);
        when(rideEarningsClient.trips(eq(DRIVER), any(), any())).thenReturn(List.of());
        when(paymentRepository.findSucceededForDriverBetween(eq(DRIVER), any(), any())).thenReturn(List.of());
        when(driverOnlineClient.onlineMinutes(eq(DRIVER), any(), any())).thenReturn(0L);

        EarningsSummaryResponse summary = service.summary(DRIVER, null, null);

        assertEquals(cairoToday.toString(), summary.asOf());
        assertEquals(cairoToday.toString(), summary.period().to());
        assertEquals("2026-12-01", summary.period().from());
    }

    @Test
    void aRangeWiderThanTheConfiguredLimitIsRejected() {
        ReflectionTestUtils.setField(service, "maxRangeDays", 31);
        try {
            service.summary(DRIVER, LocalDate.of(2026, 1, 1), LocalDate.of(2026, 12, 31));
            throw new AssertionError("expected the range to be rejected");
        } catch (org.springframework.web.server.ResponseStatusException e) {
            assertEquals(400, e.getStatusCode().value());
        }
    }

    // ---------------------------------------------------------------- fixtures

    private static Payment payment(UUID rideId, String amount, String tip, String fee, String method, Instant createdAt) {
        return Payment.builder()
                .id(UUID.randomUUID())
                .rideId(rideId)
                .riderId(UUID.randomUUID())
                .driverId(DRIVER)
                .amount(new BigDecimal(amount))
                .currency("EGP")
                .status(PaymentStatus.SUCCEEDED)
                .paymentMethod(method)
                .tipAmount(new BigDecimal(tip))
                .serviceFeeAmount(new BigDecimal(fee))
                .createdAt(createdAt)
                .build();
    }

    private static RideEarningsClient.TripFact fact(UUID rideId, String status, Instant completedAt, String cancelledBy) {
        return factWithAddress(rideId, status, completedAt, cancelledBy, null, null);
    }

    private static RideEarningsClient.TripFact factWithAddress(
            UUID rideId, String status, Instant completedAt, String cancelledBy, String from, String to) {
        return new RideEarningsClient.TripFact(
                rideId,
                status,
                completedAt.minusSeconds(1800),
                completedAt.minusSeconds(1500),
                completedAt,
                7.5,
                cancelledBy,
                30.0,
                31.0,
                30.1,
                31.1,
                from,
                to);
    }

    private static Instant at(int year, int month, int day, int hour, int minute) {
        return LocalDate.of(year, month, day).atTime(hour, minute)
                .atZone(java.time.ZoneId.of("Africa/Cairo")).toInstant();
    }
}
