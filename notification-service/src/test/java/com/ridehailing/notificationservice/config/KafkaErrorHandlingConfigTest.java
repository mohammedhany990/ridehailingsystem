package com.ridehailing.notificationservice.config;

import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.kafka.listener.ConsumerRecordRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.listener.MessageListenerContainer;
import org.springframework.util.backoff.FixedBackOff;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

class KafkaErrorHandlingConfigTest {

    @Test
    void poisonRecordIsRetriedThenSentToTheRecoverer() {
        ConsumerRecordRecoverer recoverer = mock(ConsumerRecordRecoverer.class);
        DefaultErrorHandler handler = KafkaErrorHandlingConfig.errorHandler(recoverer, new FixedBackOff(0L, 2L));
        Consumer<?, ?> consumer = mock(Consumer.class);
        MessageListenerContainer container = mock(MessageListenerContainer.class);
        ConsumerRecord<String, String> record = new ConsumerRecord<>("ride-events", 0, 5L, "k", "v");
        RuntimeException failure = new RuntimeException("boom");

        handler.handleOne(failure, record, consumer, container);
        handler.handleOne(failure, record, consumer, container);
        verify(recoverer, never()).accept(any(), any());

        handler.handleOne(failure, record, consumer, container);
        verify(recoverer, times(1)).accept(any(), any());
    }
}
