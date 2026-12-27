package com.ridehailing.notificationservice.service;

import com.ridehailing.notificationservice.entity.Notification;
import com.ridehailing.notificationservice.entity.NotificationType;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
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
                String language = contact.language();
                MimeMessage message = mailSender.createMimeMessage();
                MimeMessageHelper helper = new MimeMessageHelper(
                        message, MimeMessageHelper.MULTIPART_MODE_MIXED_RELATED, "UTF-8");
                if (fromAddress != null && !fromAddress.isBlank()) {
                    helper.setFrom(fromAddress);
                }
                helper.setTo(contact.email());
                helper.setSubject(BrandedEmail.subject(notification, language));
                helper.setText(BrandedEmail.html(notification, contact.name(), language), true);
                mailSender.send(message);
                log.info("Sent {} email to {} in {}", notification.getType(), contact.email(), language);
            } catch (Exception e) {
                log.warn("Email delivery failed for user {}: {}", notification.getUserId(), e.getMessage());
            }
        }, () -> log.debug("No email on record for user {}, skipping email channel", notification.getUserId()));
    }
}
