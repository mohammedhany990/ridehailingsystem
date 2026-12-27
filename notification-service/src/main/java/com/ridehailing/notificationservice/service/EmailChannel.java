package com.ridehailing.notificationservice.service;

import com.ridehailing.notificationservice.entity.Notification;
import com.ridehailing.notificationservice.entity.NotificationType;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

import java.util.EnumSet;
import java.util.Set;

@Slf4j
@Component
public class EmailChannel implements NotificationChannel {

    private static final Set<NotificationType> EMAILED_TYPES =
            EnumSet.of(NotificationType.PAYMENT_SUCCEEDED, NotificationType.PAYMENT_FAILED);

    private final JavaMailSender mailSender;
    private final UserContactClient contacts;
    private final String fromAddress;

    public EmailChannel(JavaMailSender mailSender,
                        UserContactClient contacts,
                        @Value("${app.email.from:}") String fromAddress) {
        this.mailSender = mailSender;
        this.contacts = contacts;
        this.fromAddress = fromAddress;
    }

    @Override
    public void deliver(Notification notification) {
        if (!EMAILED_TYPES.contains(notification.getType())) {
            return;
        }
        contacts.findContact(notification.getUserId()).ifPresentOrElse(contact -> {
            try {
                SimpleMailMessage message = new SimpleMailMessage();
                if (fromAddress != null && !fromAddress.isBlank()) {
                    message.setFrom(fromAddress);
                }
                message.setTo(contact.email());
                message.setSubject(notification.getTitle() + " - Ryde");
                message.setText(buildBody(contact.name(), notification));
                mailSender.send(message);
                log.info("Sent {} email to {}", notification.getType(), contact.email());
            } catch (Exception e) {
                log.warn("Email delivery failed for user {}: {}", notification.getUserId(), e.getMessage());
            }
        }, () -> log.debug("No email on record for user {}, skipping email channel", notification.getUserId()));
    }

    private String buildBody(String name, Notification notification) {
        String greeting = (name == null || name.isBlank()) ? "Hi," : "Hi " + name + ",";
        StringBuilder body = new StringBuilder(greeting)
                .append("\n\n")
                .append(notification.getBody())
                .append("\n\nRide reference: ").append(notification.getRideId())
                .append("\n\nYou can view the full receipt in the app.")
                .append("\n\n- Ryde");
        return body.toString();
    }
}
