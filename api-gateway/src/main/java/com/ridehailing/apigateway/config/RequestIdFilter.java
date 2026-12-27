package com.ridehailing.apigateway.config;

import com.ridehailing.contract.RequestId;
import org.slf4j.MDC;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.util.UUID;
import java.util.regex.Pattern;

@Component
public class RequestIdFilter implements GlobalFilter, Ordered {

    public static final String HEADER = RequestId.HEADER;
    private static final Pattern SAFE = Pattern.compile("^[A-Za-z0-9._-]{8,64}$");

    static String resolve(String incoming) {
        return incoming != null && SAFE.matcher(incoming).matches() ? incoming : UUID.randomUUID().toString();
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String id = resolve(exchange.getRequest().getHeaders().getFirst(HEADER));
        ServerWebExchange mutated = exchange.mutate()
                .request(exchange.getRequest().mutate().header(HEADER, id).build())
                .build();
        mutated.getResponse().getHeaders().set(HEADER, id);
        MDC.put(RequestId.KEY, id);
        return chain.filter(mutated).doFinally(done -> MDC.remove(RequestId.KEY));
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }
}
