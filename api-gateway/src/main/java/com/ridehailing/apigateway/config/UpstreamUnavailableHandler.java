package com.ridehailing.apigateway.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.server.WebExceptionHandler;
import reactor.core.publisher.Mono;

import java.net.ConnectException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeoutException;

/**
 * A service that is restarting is not a broken request. Without this the gateway answers with its own
 * 500 while an instance is gone, which reads to a client as a bug rather than as "try again in a
 * moment" - and a client has no reason to retry a 500. Everything else keeps the default handler.
 */
@Component
@Order(-2)
public class UpstreamUnavailableHandler implements WebExceptionHandler {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Override
    public Mono<Void> handle(ServerWebExchange exchange, Throwable ex) {
        if (exchange.getResponse().isCommitted() || !unavailable(ex)) {
            return Mono.error(ex);
        }

        exchange.getResponse().setStatusCode(HttpStatus.SERVICE_UNAVAILABLE);
        exchange.getResponse().getHeaders().setContentType(MediaType.APPLICATION_JSON);

        byte[] body;
        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("success", false);
            payload.put("code", "SERVICE_UNAVAILABLE");
            payload.put("message", "This service is restarting. Please try again in a moment.");
            payload.put("data", null);
            payload.put("errors", List.of());
            body = MAPPER.writeValueAsBytes(payload);
        } catch (Exception e) {
            body = "{\"success\":false,\"code\":\"SERVICE_UNAVAILABLE\",\"message\":\"Service unavailable\"}"
                    .getBytes(StandardCharsets.UTF_8);
        }

        DataBuffer buffer = exchange.getResponse().bufferFactory().wrap(body);
        return exchange.getResponse().writeWith(Mono.just(buffer));
    }

    private boolean unavailable(Throwable ex) {
        Throwable cause = ex;
        for (int depth = 0; cause != null && depth < 12; depth++, cause = cause.getCause()) {
            String name = cause.getClass().getName();
            if (cause instanceof ConnectException
                    || cause instanceof TimeoutException
                    || name.endsWith("AnnotatedConnectException")
                    || (name.contains("gateway") && name.endsWith("NotFoundException"))) {
                return true;
            }
        }
        return false;
    }
}
