package com.ridehailing.notificationservice.service;

import com.ridehailing.notificationservice.entity.Notification;
import com.ridehailing.notificationservice.entity.NotificationType;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EmailChannelTest {

    private JavaMailSender mailSender;
    private UserContactClient contacts;
    private EmailChannel channel;
    private final UUID userId = UUID.randomUUID();

    @BeforeEach
    void setUp() {
        mailSender = mock(JavaMailSender.class);
        contacts = mock(UserContactClient.class);
        channel = new EmailChannel(mailSender, contacts, "noreply@ryde.local");
    }

    private Notification notification(NotificationType type) {
        return Notification.builder()
                .id(UUID.randomUUID()).userId(userId).type(type)
                .title(type == NotificationType.PAYMENT_SUCCEEDED ? "Payment successful" : "Payment failed")
                .body("Your payment of 85.50 EGP for this ride went through.")
                .rideId(UUID.randomUUID()).read(false).createdAt(Instant.now()).build();
    }

    @Test
    void paymentSuccessSendsEmailToUser() {
        when(contacts.findContact(userId))
                .thenReturn(Optional.of(new UserContactClient.UserContact("rider@test.com", "Rider")));

        channel.deliver(notification(NotificationType.PAYMENT_SUCCEEDED));

        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(captor.capture());
        SimpleMailMessage sent = captor.getValue();
        assertThat(sent.getTo()).containsExactly("rider@test.com");
        assertThat(sent.getFrom()).isEqualTo("noreply@ryde.local");
        assertThat(sent.getSubject()).contains("Payment successful");
        assertThat(sent.getText()).contains("85.50 EGP").contains("Hi Rider,");
    }

    @Test
    void blankFromLeavesTheHeaderToTheMailServer() {
        EmailChannel withoutFrom = new EmailChannel(mailSender, contacts, "");
        when(contacts.findContact(userId))
                .thenReturn(Optional.of(new UserContactClient.UserContact("rider@test.com", "Rider")));

        withoutFrom.deliver(notification(NotificationType.PAYMENT_SUCCEEDED));

        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(captor.capture());
        assertThat(captor.getValue().getFrom()).isNull();
        assertThat(captor.getValue().getTo()).containsExactly("rider@test.com");
    }

    @Test
    void nonPaymentTypesAreSkipped() {
        channel.deliver(notification(NotificationType.RIDE_COMPLETED));
        verify(mailSender, never()).send(any(SimpleMailMessage.class));
    }

    @Test
    void missingContactIsSkipped() {
        when(contacts.findContact(userId)).thenReturn(Optional.empty());
        channel.deliver(notification(NotificationType.PAYMENT_SUCCEEDED));
        verify(mailSender, never()).send(any(SimpleMailMessage.class));
    }

    @Test
    void mailFailureDoesNotPropagate() {
        when(contacts.findContact(userId))
                .thenReturn(Optional.of(new UserContactClient.UserContact("rider@test.com", "Rider")));
        org.mockito.Mockito.doThrow(new RuntimeException("smtp down"))
                .when(mailSender).send(any(SimpleMailMessage.class));

        channel.deliver(notification(NotificationType.PAYMENT_FAILED));
        verify(mailSender).send(any(SimpleMailMessage.class));
    }
}
