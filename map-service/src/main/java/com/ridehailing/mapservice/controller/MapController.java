package com.ridehailing.mapservice.controller;


import com.ridehailing.contract.ApiResponse;
import com.ridehailing.contract.MapCode;
import com.ridehailing.mapservice.dto.PlaceSearchResponse;
import com.ridehailing.mapservice.dto.RouteInfo;
import com.ridehailing.mapservice.dto.RouteRequest;
import com.ridehailing.mapservice.dto.RouteResponse;
import com.ridehailing.mapservice.service.MapService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Pattern;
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
    public ApiResponse<RouteResponse> route(
            @RequestBody RouteRequest request
    ) {

        java.util.List<RouteInfo> routes = mapService.calculateRoutes(request);
        int selected = mapService.selectedIndex(request, routes);

        return ApiResponse.success(MapCode.ROUTE_CALCULATED, "Route calculated", RouteResponse.builder()
                .route(routes.get(selected))
                .routes(routes)
                .selectedIndex(selected)
                .build());
    }

    @GetMapping("/search")
    public ApiResponse<PlaceSearchResponse> search(
            @RequestParam @NotBlank @Size(min = 2, max = 120) String q,
            @RequestParam(defaultValue = "5") @Min(1) @Max(8) int limit,
            @RequestParam(required = false) @Min(-90) @Max(90) Double lat,
            @RequestParam(required = false) @Min(-180) @Max(180) Double lng,
            // The search endpoint never took a language at all: the client sent lang=en and the service
            // answered in whatever script the provider returned, which is how an English search for Giza
            // came back as "الجيزة" and then travelled to an English screen.
            @RequestParam(required = false) @Pattern(regexp = "(?i)en|ar|de|fr|it", message = "Unsupported language") String lang
    ) {

        return ApiResponse.success(MapCode.PLACES_FOUND, "Places found", PlaceSearchResponse.builder()
                .results(mapService.searchPlaces(q.trim(), limit, lat, lng, lang))
                .build());
    }

    @GetMapping("/reverse")
    public ApiResponse<PlaceSearchResponse> reverse(
            @RequestParam @Min(-90) @Max(90) double lat,
            @RequestParam @Min(-180) @Max(180) double lng,
            @RequestParam(required = false) @Pattern(regexp = "(?i)en|ar|de|fr|it", message = "Unsupported language") String lang
    ) {

        return ApiResponse.success(MapCode.PLACE_FOUND, "Place found", PlaceSearchResponse.builder()
                .results(mapService.reversePlace(lat, lng, lang).map(List::of).orElse(List.of()))
                .build());
    }
}
