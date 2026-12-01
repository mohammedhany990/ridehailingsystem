package com.ridehailing.mapservice.controller;


import com.ridehailing.mapservice.dto.PlaceSearchResponse;
import com.ridehailing.mapservice.dto.RouteInfo;
import com.ridehailing.mapservice.dto.RouteRequest;
import com.ridehailing.mapservice.dto.RouteResponse;
import com.ridehailing.mapservice.service.MapService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/maps")
@RequiredArgsConstructor
@Validated
public class MapController {

    private final MapService mapService;

    @PostMapping("/route")
    public RouteResponse route(
            @RequestBody RouteRequest request
    ) {

        java.util.List<RouteInfo> routes = mapService.calculateRoutes(request);
        int selected = mapService.selectedIndex(request, routes);

        return RouteResponse.builder()
                .route(routes.get(selected))
                .routes(routes)
                .selectedIndex(selected)
                .build();
    }

    @GetMapping("/search")
    public PlaceSearchResponse search(
            @RequestParam @NotBlank @Size(min = 2, max = 120) String q,
            @RequestParam(defaultValue = "5") @Min(1) @Max(8) int limit,
            @RequestParam(required = false) @Min(-90) @Max(90) Double lat,
            @RequestParam(required = false) @Min(-180) @Max(180) Double lng
    ) {

        return PlaceSearchResponse.builder()
                .results(mapService.searchPlaces(q.trim(), limit, lat, lng))
                .build();
    }

    @GetMapping("/reverse")
    public PlaceSearchResponse reverse(
            @RequestParam @Min(-90) @Max(90) double lat,
            @RequestParam @Min(-180) @Max(180) double lng
    ) {

        return PlaceSearchResponse.builder()
                .results(mapService.reversePlace(lat, lng).map(List::of).orElse(List.of()))
                .build();
    }
}
