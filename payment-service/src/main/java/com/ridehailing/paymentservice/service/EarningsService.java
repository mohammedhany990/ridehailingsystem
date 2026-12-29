package com.ridehailing.paymentservice.service;

import com.ridehailing.paymentservice.client.DriverOnlineClient;
import com.ridehailing.paymentservice.client.PlaceLabelClient;
import com.ridehailing.paymentservice.client.RideEarningsClient;
import com.ridehailing.paymentservice.dto.earnings.EarningsDay;
import com.ridehailing.paymentservice.dto.earnings.EarningsMonth;
import com.ridehailing.paymentservice.dto.earnings.EarningsPeriod;
import com.ridehailing.paymentservice.dto.earnings.EarningsSummaryResponse;
import com.ridehailing.paymentservice.dto.earnings.EarningsTotals;
import com.ridehailing.paymentservice.dto.earnings.EarningsTripRow;
import com.ridehailing.paymentservice.dto.earnings.EarningsTripsResponse;
import com.ridehailing.paymentservice.entity.Payment;
import com.ridehailing.paymentservice.entity.PaymentStatus;
import com.ridehailing.paymentservice.repository.PaymentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Driver earnings for a period, built from rows that already exist.
 *
 * <p>A trip counts as earnings when ride-service reports it COMPLETED and payment-service
 * holds a SUCCEEDED payment for the same ride. The fare, tip, service fee and payment method
 * come from that payment row; the times, distance and route come from the ride. Nothing is
 * estimated: a completed trip that was never paid is not money and does not appear.</p>
 *
 * <p>The totals are summed from the month rows, and the month rows from the day rows, so
 * the three levels of the page always agree with each other.</p>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EarningsService {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
    private static final String METHOD_CASH = "CASH";
    private static final String METHOD_CARD = "CARD";

    private final PaymentRepository paymentRepository;
    private final RideEarningsClient rideEarningsClient;
    private final DriverOnlineClient driverOnlineClient;
    private final PlaceLabelClient placeLabelClient;

    @Value("${app.earnings.time-zone:Africa/Cairo}")
    private String timeZone;

    @Value("${app.payments.currency:EGP}")
    private String defaultCurrency;

    @Value("${app.earnings.max-range-days:366}")
    private int maxRangeDays;

    @Value("${app.earnings.payout.weekday:MONDAY}")
    private String payoutWeekday;

    @Value("${app.earnings.payout.hour:10}")
    private int payoutHour;

    @Value("${app.earnings.payout.time-zone:Africa/Cairo}")
    private String payoutTimeZone;

    /** Wall clock for "today". Replaced in tests through {@link #useClock(Clock)}. */
    private Clock clock = Clock.systemDefaultZone();

    public EarningsSummaryResponse summary(UUID driverId, LocalDate from, LocalDate to) {
        Period period = validate(from, to);
        Loaded loaded = load(driverId, period);
        List<EarningsMonth> months = buildMonths(loaded, period);
        EarningsTotals totals = buildTotals(loaded, months, period, driverId);
        return new EarningsSummaryResponse(
                new EarningsPeriod(period.from().toString(), period.to().toString()),
                loaded.currency(),
                totals,
                months,
                nextPayoutAt(),
                period.zone().getId(),
                today(period.zone()).toString());
    }

    /**
     * Today in the earnings zone. The zone is the one this service buckets days in, never the
     * zone of the machine the service happens to run on: at 23:30 UTC it is already tomorrow
     * in Cairo, and a driver's page must say tomorrow.
     */
    private LocalDate today(ZoneId zone) {
        return LocalDate.now(clock.withZone(zone));
    }

    /** Test seam: replaces the wall clock so the zone boundary can be exercised. */
    void useClock(Clock clock) {
        this.clock = clock;
    }

    public EarningsTripsResponse trips(UUID driverId, LocalDate from, LocalDate to, int page, int size) {
        Period period = validate(from, to);
        Loaded loaded = load(driverId, period);

        int safeSize = size <= 0 ? 20 : Math.min(size, 100);
        int safePage = Math.max(page, 0);
        int start = safePage * safeSize;
        List<Earning> slice = start >= loaded.earnings().size()
                ? List.of()
                : loaded.earnings().subList(start, Math.min(start + safeSize, loaded.earnings().size()));

        Map<String, String> labels = placeLabelClient.resolve(coordinatesOf(slice));

        List<EarningsTripRow> items = new ArrayList<>(slice.size());
        for (Earning earning : slice) {
            items.add(new EarningsTripRow(
                    earning.rideId(),
                    iso(earning.startedAt()),
                    labelFor(labels, earning.pickupAddress(), earning.pickupLat(), earning.pickupLng()),
                    labelFor(labels, earning.dropoffAddress(), earning.dropoffLat(), earning.dropoffLng()),
                    earning.pickupLat(),
                    earning.pickupLng(),
                    earning.dropoffLat(),
                    earning.dropoffLng(),
                    earning.distanceKm(),
                    earning.durationMin(),
                    earning.fare(),
                    earning.tip(),
                    earning.serviceFee(),
                    earning.net(),
                    earning.paymentMethod(),
                    earning.currency()));
        }
        return new EarningsTripsResponse(items, safePage, safeSize, loaded.earnings().size(), loaded.currency());
    }

    // ---------------------------------------------------------------- loading

    private record Period(LocalDate from, LocalDate to, ZoneId zone, Instant fromInstant, Instant toExclusive) {
    }

    private record Earning(
            UUID rideId,
            Instant at,
            LocalDate day,
            Instant startedAt,
            BigDecimal fare,
            BigDecimal tip,
            BigDecimal serviceFee,
            BigDecimal net,
            String paymentMethod,
            String currency,
            Double distanceKm,
            Long durationMin,
            Double pickupLat,
            Double pickupLng,
            Double dropoffLat,
            Double dropoffLng,
            String pickupAddress,
            String dropoffAddress
    ) {
    }

    private record Loaded(List<Earning> earnings, long cancelledTrips, String currency) {
    }

    private Loaded load(UUID driverId, Period period) {
        List<RideEarningsClient.TripFact> facts = rideEarningsClient.trips(driverId, period.from(), period.to());

        // A ride finished at 23:58 can be paid at 00:02, so the payment window is widened by a
        // day on each side and the trip is then attributed by its completion time.
        Instant payFrom = period.fromInstant().minus(Duration.ofDays(1));
        Instant payTo = period.toExclusive().plus(Duration.ofDays(1));
        Map<UUID, Payment> paymentsByRide = new HashMap<>();
        for (Payment payment : paymentRepository.findSucceededForDriverBetween(driverId, payFrom, payTo)) {
            if (payment.getRideId() != null) {
                paymentsByRide.putIfAbsent(payment.getRideId(), payment);
            }
        }

        List<Earning> earnings = new ArrayList<>();
        long cancelledByDriver = 0;
        String currency = null;

        for (RideEarningsClient.TripFact fact : facts) {
            if (fact.rideId() == null) {
                continue;
            }
            if ("CANCELLED".equalsIgnoreCase(fact.status())) {
                if ("DRIVER".equalsIgnoreCase(fact.cancelledBy())) {
                    cancelledByDriver++;
                }
                continue;
            }
            if (!"COMPLETED".equalsIgnoreCase(fact.status())) {
                continue;
            }
            Payment payment = paymentsByRide.get(fact.rideId());
            if (payment == null || payment.getStatus() != PaymentStatus.SUCCEEDED) {
                continue;
            }
            Instant at = fact.completedAt() != null ? fact.completedAt() : payment.getCreatedAt();
            if (at == null || at.isBefore(period.fromInstant()) || !at.isBefore(period.toExclusive())) {
                continue;
            }
            BigDecimal fare = money(payment.getAmount());
            BigDecimal tip = money(payment.getTipAmount());
            BigDecimal serviceFee = money(payment.getServiceFeeAmount());
            BigDecimal net = fare.add(tip).subtract(serviceFee).setScale(2, RoundingMode.HALF_UP);
            String paymentCurrency = payment.getCurrency() != null && !payment.getCurrency().isBlank()
                    ? payment.getCurrency()
                    : currency();
            if (currency == null) {
                currency = paymentCurrency;
            }
            Instant startedAt = fact.startedAt() != null ? fact.startedAt() : fact.requestedAt();
            earnings.add(new Earning(
                    fact.rideId(),
                    at,
                    at.atZone(period.zone()).toLocalDate(),
                    startedAt,
                    fare,
                    tip,
                    serviceFee,
                    net,
                    payment.getPaymentMethod() == null ? METHOD_CARD : payment.getPaymentMethod(),
                    paymentCurrency,
                    fact.distanceKm(),
                    durationMinutes(startedAt, fact.completedAt()),
                    fact.pickupLat(),
                    fact.pickupLng(),
                    fact.dropoffLat(),
                    fact.dropoffLng(),
                    fact.pickupAddress(),
                    fact.dropoffAddress()));
        }

        earnings.sort(Comparator.comparing(Earning::at).reversed());
        return new Loaded(earnings, cancelledByDriver, currency != null ? currency : currency());
    }

    // ---------------------------------------------------------------- aggregation

    private static final class DayAggregate {
        long trips;
        BigDecimal gross = ZERO;
        BigDecimal net = ZERO;
    }

    private List<EarningsMonth> buildMonths(Loaded loaded, Period period) {
        Map<LocalDate, DayAggregate> byDay = new TreeMap<>();
        for (LocalDate date = period.from(); !date.isAfter(period.to()); date = date.plusDays(1)) {
            byDay.put(date, new DayAggregate());
        }
        for (Earning earning : loaded.earnings()) {
            DayAggregate aggregate = byDay.get(earning.day());
            if (aggregate == null) {
                aggregate = new DayAggregate();
                byDay.put(earning.day(), aggregate);
            }
            aggregate.trips++;
            aggregate.gross = aggregate.gross.add(earning.fare());
            aggregate.net = aggregate.net.add(earning.net());
        }

        Map<YearMonth, List<EarningsDay>> daysByMonth = new TreeMap<>(Comparator.reverseOrder());
        byDay.forEach((date, aggregate) -> daysByMonth
                .computeIfAbsent(YearMonth.from(date), key -> new ArrayList<>())
                .add(new EarningsDay(
                        date.toString(),
                        date.toString(),
                        aggregate.trips,
                        aggregate.gross.setScale(2, RoundingMode.HALF_UP),
                        aggregate.net.setScale(2, RoundingMode.HALF_UP))));

        List<EarningsMonth> months = new ArrayList<>();
        daysByMonth.forEach((month, days) -> {
            long trips = 0;
            BigDecimal gross = ZERO;
            BigDecimal net = ZERO;
            for (EarningsDay day : days) {
                trips += day.trips();
                gross = gross.add(day.grossEarnings());
                net = net.add(day.netEarnings());
            }
            months.add(new EarningsMonth(
                    month.toString(),
                    month.toString(),
                    trips,
                    gross.setScale(2, RoundingMode.HALF_UP),
                    net.setScale(2, RoundingMode.HALF_UP),
                    List.copyOf(days)));
        });
        return months;
    }

    private EarningsTotals buildTotals(Loaded loaded, List<EarningsMonth> months, Period period, UUID driverId) {
        long trips = 0;
        BigDecimal gross = ZERO;
        BigDecimal net = ZERO;
        for (EarningsMonth month : months) {
            trips += month.trips();
            gross = gross.add(month.grossEarnings());
            net = net.add(month.netEarnings());
        }

        BigDecimal tips = ZERO;
        BigDecimal serviceFee = ZERO;
        BigDecimal cash = ZERO;
        BigDecimal card = ZERO;
        for (Earning earning : loaded.earnings()) {
            tips = tips.add(earning.tip());
            serviceFee = serviceFee.add(earning.serviceFee());
            BigDecimal collected = earning.fare().add(earning.tip());
            if (METHOD_CASH.equalsIgnoreCase(earning.paymentMethod())) {
                cash = cash.add(collected);
            } else {
                card = card.add(collected);
            }
        }
        BigDecimal bonuses = ZERO;
        gross = gross.setScale(2, RoundingMode.HALF_UP);
        net = net.setScale(2, RoundingMode.HALF_UP);
        tips = tips.setScale(2, RoundingMode.HALF_UP);
        serviceFee = serviceFee.setScale(2, RoundingMode.HALF_UP);
        cash = cash.setScale(2, RoundingMode.HALF_UP);
        card = card.setScale(2, RoundingMode.HALF_UP);
        BigDecimal owed = net.subtract(cash).setScale(2, RoundingMode.HALF_UP);

        Long online = driverOnlineClient.onlineMinutes(driverId, period.from(), period.to());
        long onlineMinutes = online == null ? 0 : Math.max(online, 0);

        BigDecimal averagePerTrip = trips == 0
                ? null
                : gross.divide(BigDecimal.valueOf(trips), 2, RoundingMode.HALF_UP);
        BigDecimal averagePerHour = null;
        if (onlineMinutes > 0) {
            BigDecimal hours = BigDecimal.valueOf(onlineMinutes).divide(BigDecimal.valueOf(60), 6, RoundingMode.HALF_UP);
            if (hours.signum() > 0) {
                averagePerHour = net.divide(hours, 2, RoundingMode.HALF_UP);
            }
        }

        return new EarningsTotals(
                trips,
                gross,
                serviceFee,
                net,
                tips,
                bonuses,
                cash,
                card,
                owed,
                onlineMinutes,
                loaded.cancelledTrips(),
                averagePerTrip,
                averagePerHour,
                loaded.currency());
    }

    // ---------------------------------------------------------------- payout

    /**
     * The next payout run: the configured weekday and hour after now. The platform does not
     * execute payouts yet, so this is the schedule the driver is owed against, not a receipt.
     */
    private String nextPayoutAt() {
        ZoneId zone = ZoneId.of(payoutTimeZone == null || payoutTimeZone.isBlank() ? "Africa/Cairo" : payoutTimeZone);
        DayOfWeek target;
        try {
            target = DayOfWeek.valueOf((payoutWeekday == null || payoutWeekday.isBlank() ? "MONDAY" : payoutWeekday)
                    .trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            target = DayOfWeek.MONDAY;
        }
        int hour = payoutHour < 0 || payoutHour > 23 ? 10 : payoutHour;
        ZonedDateTime now = ZonedDateTime.now(zone);
        LocalDate day = now.toLocalDate().with(TemporalAdjusters.nextOrSame(target));
        ZonedDateTime candidate = day.atTime(hour, 0).atZone(zone);
        if (!candidate.isAfter(now)) {
            candidate = day.plusWeeks(1).atTime(hour, 0).atZone(zone);
        }
        return candidate.toInstant().toString();
    }

    // ---------------------------------------------------------------- helpers

    private Period validate(LocalDate from, LocalDate to) {
        ZoneId zone = ZoneId.of(timeZone == null || timeZone.isBlank() ? "Africa/Cairo" : timeZone);
        LocalDate resolvedTo = to != null ? to : today(zone);
        LocalDate resolvedFrom = from != null ? from : resolvedTo.withDayOfMonth(1);
        if (resolvedTo.isBefore(resolvedFrom)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "to must not be before from");
        }
        long days = ChronoUnit.DAYS.between(resolvedFrom, resolvedTo) + 1;
        int limit = maxRangeDays <= 0 ? 366 : maxRangeDays;
        if (days > limit) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Range is limited to " + limit + " days");
        }
        return new Period(
                resolvedFrom,
                resolvedTo,
                zone,
                resolvedFrom.atStartOfDay(zone).toInstant(),
                resolvedTo.plusDays(1).atStartOfDay(zone).toInstant());
    }

    private List<PlaceLabelClient.Coordinate> coordinatesOf(List<Earning> earnings) {
        List<PlaceLabelClient.Coordinate> coordinates = new ArrayList<>(earnings.size() * 2);
        for (Earning earning : earnings) {
            if (earning.pickupLat() != null && earning.pickupLng() != null) {
                coordinates.add(new PlaceLabelClient.Coordinate(earning.pickupLat(), earning.pickupLng()));
            }
            if (earning.dropoffLat() != null && earning.dropoffLng() != null) {
                coordinates.add(new PlaceLabelClient.Coordinate(earning.dropoffLat(), earning.dropoffLng()));
            }
        }
        return coordinates;
    }

    private String labelFor(Map<String, String> labels, String stored, Double lat, Double lng) {
        if (stored != null && !stored.isBlank()) {
            return stored;
        }
        String key = PlaceLabelClient.key(lat, lng);
        return key == null ? null : labels.get(key);
    }

    private String currency() {
        return defaultCurrency == null || defaultCurrency.isBlank() ? "EGP" : defaultCurrency;
    }

    private static BigDecimal money(BigDecimal value) {
        return value == null ? ZERO : value.setScale(2, RoundingMode.HALF_UP);
    }

    private static Long durationMinutes(Instant startedAt, Instant completedAt) {
        if (startedAt == null || completedAt == null || completedAt.isBefore(startedAt)) {
            return null;
        }
        return Duration.between(startedAt, completedAt).toMinutes();
    }

    private static String iso(Instant instant) {
        return instant == null ? null : instant.toString();
    }
}
