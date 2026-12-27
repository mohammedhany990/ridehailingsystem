package com.ridehailing.notificationservice.service;

import com.ridehailing.notificationservice.entity.Notification;
import com.ridehailing.notificationservice.entity.NotificationType;
import jakarta.mail.BodyPart;
import jakarta.mail.Multipart;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.javamail.JavaMailSender;

import java.time.Instant;
import java.util.Optional;
import java.util.Properties;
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
        when(mailSender.createMimeMessage()).thenAnswer(invocation -> new MimeMessage(Session.getInstance(new Properties())));
        contacts = mock(UserContactClient.class);
        channel = new EmailChannel(mailSender, contacts, "ryde@test.local");
    }

    private Notification notification(NotificationType type) {
        return Notification.builder()
                .id(UUID.randomUUID()).userId(userId).type(type).audience("RIDER")
                .params("{\"amount\":\"45.00\",\"currency\":\"EGP\"}")
                .title(type == NotificationType.PAYMENT_SUCCEEDED ? "Payment successful" : "Payment failed")
                .body("Your payment of 45.00 EGP for this ride went through.")
                .rideId(UUID.fromString("11111111-2222-3333-4444-555555555555"))
                .read(false).createdAt(Instant.now()).build();
    }

    private MimeMessage sentMessage() {
        ArgumentCaptor<MimeMessage> captor = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mailSender).send(captor.capture());
        return captor.getValue();
    }

    private String htmlOf(MimeMessage message) throws Exception {
        return findHtml(message.getContent());
    }

    private String findHtml(Object content) throws Exception {
        if (content instanceof String text) {
            return text;
        }
        if (content instanceof Multipart multipart) {
            for (int i = 0; i < multipart.getCount(); i++) {
                BodyPart part = multipart.getBodyPart(i);
                String found = findHtml(part.getContent());
                if (found != null && found.contains("<html")) {
                    return found;
                }
            }
        }
        return null;
    }

    @Test
    void paymentSuccessSendsBrandedHtmlToUser() throws Exception {
        when(contacts.findContact(userId))
                .thenReturn(Optional.of(new UserContactClient.UserContact("rider@test.com", "Rider", "en")));

        channel.deliver(notification(NotificationType.PAYMENT_SUCCEEDED));

        MimeMessage sent = sentMessage();
        assertThat(sent.getAllRecipients()[0].toString()).isEqualTo("rider@test.com");
        assertThat(sent.getFrom()[0].toString()).isEqualTo("ryde@test.local");
        assertThat(sent.getSubject()).contains("Payment successful");
        String html = htmlOf(sent);
        assertThat(html).isNotNull();
        assertThat(html).contains("Ryde", "email-heading", "ride-reference", "RCT-11111111", "45.00 EGP", "Hi Rider,");
        assertThat(html).contains("dir=\"ltr\"");
    }

    @Test
    void arabicRecipientGetsTheArabicTemplate() throws Exception {
        when(contacts.findContact(userId))
                .thenReturn(Optional.of(new UserContactClient.UserContact("rider@test.com", "Rider", "ar")));

        channel.deliver(notification(NotificationType.PAYMENT_SUCCEEDED));

        MimeMessage sent = sentMessage();
        String html = htmlOf(sent);
        assertThat(html).isNotNull();
        assertThat(html).contains("dir=\"rtl\"", "lang=\"ar\"", "تم الدفع بنجاح", "مرجع الرحلة", "RCT-11111111");
        assertThat(html).contains("45.00 EGP");
        assertThat(html).doesNotContain("Payment successful", "Your payment of");
    }

    @Test
    void blankFromLeavesTheHeaderToTheMailServer() throws Exception {
        EmailChannel withoutFrom = new EmailChannel(mailSender, contacts, "");
        when(contacts.findContact(userId))
                .thenReturn(Optional.of(new UserContactClient.UserContact("rider@test.com", "Rider", "en")));

        withoutFrom.deliver(notification(NotificationType.PAYMENT_SUCCEEDED));

        assertThat(sentMessage().getFrom()).isNull();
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
        verify(mailSender, never()).send(any(MimeMessage.class));
    }

    @Test
    void missingContactIsSkipped() {
        when(contacts.findContact(userId)).thenReturn(Optional.empty());
        channel.deliver(notification(NotificationType.PAYMENT_SUCCEEDED));
        verify(mailSender, never()).send(any(MimeMessage.class));
    }

    @Test
    void mailFailureDoesNotPropagate() {
        when(contacts.findContact(userId))
                .thenReturn(Optional.of(new UserContactClient.UserContact("rider@test.com", "Rider", "en")));
        org.mockito.Mockito.doThrow(new RuntimeException("smtp down"))
                .when(mailSender).send(any(MimeMessage.class));

        channel.deliver(notification(NotificationType.PAYMENT_FAILED));
        verify(mailSender).send(any(MimeMessage.class));
    }
}
