package com.ridehailing.notificationservice.service;

import com.ridehailing.notificationservice.entity.Notification;
import com.ridehailing.notificationservice.entity.NotificationType;

import java.util.Map;

final class BrandedEmail {

    private static final String FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

    private BrandedEmail() {
    }

    static boolean isArabic(String language) {
        return "ar".equalsIgnoreCase(language);
    }

    static String subject(Notification notification, String language) {
        boolean paid = notification.getType() == NotificationType.PAYMENT_SUCCEEDED;
        if (isArabic(language)) {
            return (paid ? "تم الدفع بنجاح" : "لم تكتمل عملية الدفع") + " - Ryde";
        }
        return notification.getTitle() + " - Ryde";
    }

    static String html(Notification notification, String recipientName, String language) {
        boolean arabic = isArabic(language);
        boolean paid = notification.getType() == NotificationType.PAYMENT_SUCCEEDED;
        boolean rider = !"DRIVER".equalsIgnoreCase(notification.getAudience());
        Map<String, String> params = NotificationParameters.read(notification.getParams());
        String amount = params.getOrDefault("amount", "");
        String currency = params.getOrDefault("currency", "EGP");
        String reason = params.getOrDefault("reason", "");
        String rideRef = reference(notification);
        String greeting = greeting(recipientName, arabic);

        String heading = arabic
                ? (paid ? "تم الدفع بنجاح" : "لم تكتمل عملية الدفع")
                : (paid ? "Payment successful" : "Payment failed");
        String intro = arabic
                ? (paid
                    ? (rider ? "تمت عملية دفع مبلغ هذه الرحلة من حسابك." : "قام الراكب بدفع مبلغ هذه الرحلة.")
                    : (rider ? "لم تكتمل عملية الدفع لهذه الرحلة." : "لم تكتمل عملية دفع الراكب لهذه الرحلة."))
                : notification.getBody();
        String amountLabel = arabic ? "المبلغ" : "Amount";
        String referenceLabel = arabic ? "مرجع الرحلة" : "Ride reference";
        String reasonLabel = arabic ? "السبب" : "Reason";
        String receiptLine = arabic ? "تفاصيل الإيصال متاحة في التطبيق." : "You can view the full receipt in the app.";
        String footer = arabic
                ? "Ryde &middot; وصلتك هذه الرسالة لأن رحلة على حسابك تم دفعها."
                : "Ryde &middot; you are receiving this because a ride on your account was paid.";
        String dir = arabic ? "rtl" : "ltr";
        String align = arabic ? "right" : "left";
        String amountCell = amount.isBlank()
                ? ""
                : """
                  <tr>
                  <td style="padding:0 32px 18px 32px;font-family:%s;">
                  <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fb;border:1px solid #e3e8f2;border-radius:12px;">
                  <tr>
                  <td style="padding:16px 18px;font-family:%s;font-size:13px;color:#4a5468;">%s</td>
                  <td align="%s" style="padding:16px 18px;font-family:%s;font-size:24px;font-weight:700;color:#10151f;"><span dir="ltr">%s %s</span></td>
                  </tr>
                  </table>
                  </td>
                  </tr>
                  """.formatted(FONT, FONT, amountLabel, align.equals("right") ? "left" : "right", FONT, amount, currency);
        String reasonRow = reason.isBlank()
                ? ""
                : """
                  <tr>
                  <td style="padding:0 32px 18px 32px;font-family:%s;font-size:14px;line-height:1.55;color:#4a5468;">%s: %s</td>
                  </tr>
                  """.formatted(FONT, reasonLabel, reason);

        return """
               <!DOCTYPE html>
               <html lang="%s" dir="%s">
               <head>
               <meta charset="utf-8">
               <meta name="viewport" content="width=device-width,initial-scale=1">
               <title>%s</title>
               </head>
               <body style="margin:0;padding:0;background-color:#f4f6fb;">
               <table role="presentation" width="100%%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fb;padding:28px 12px;">
               <tr>
               <td align="center">
               <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%%;max-width:600px;background-color:#ffffff;border:1px solid #e3e8f2;border-radius:16px;">
               <tr>
               <td style="padding:34px 32px 0 32px;font-family:%s;">
               <p style="margin:0;font-size:26px;font-weight:800;letter-spacing:-0.03em;color:#10151f;">Ry<span style="color:#2f5cf0;">d</span>e</p>
               </td>
               </tr>
               <tr>
               <td style="padding:22px 32px 0 32px;font-family:%s;text-align:left;">
               <h1 id="email-heading" style="margin:0 0 10px;font-size:20px;line-height:1.3;color:#10151f;">%s</h1>
               <p style="margin:0 0 6px;font-size:15px;line-height:1.55;color:#4a5468;">%s</p>
               <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#4a5468;">%s</p>
               </td>
               </tr>
               %s%s
               <tr>
               <td style="padding:0 32px 22px 32px;font-family:%s;font-size:14px;line-height:1.55;color:#4a5468;">%s: <span id="ride-reference" dir="ltr">%s</span></td>
               </tr>
               <tr>
               <td style="padding:0 32px 22px 32px;font-family:%s;font-size:14px;line-height:1.55;color:#4a5468;">%s</td>
               </tr>
               <tr>
               <td style="padding:26px 32px 32px 32px;">
               <p style="margin:0;padding-top:18px;border-top:1px solid #eef1f7;font-family:%s;font-size:12px;line-height:1.5;color:#8a93a6;">%s</p>
               </td>
               </tr>
               </table>
               </td>
               </tr>
               </table>
               </body>
               </html>
               """.formatted(lang(arabic), dir, heading, FONT, FONT, heading, greeting, intro,
                             amountCell, reasonRow, FONT, referenceLabel, rideRef, FONT, receiptLine, FONT, footer);
    }

    private static String lang(boolean arabic) {
        return arabic ? "ar" : "en";
    }

    private static String greeting(String name, boolean arabic) {
        if (name == null || name.isBlank()) {
            return arabic ? "مرحباً،" : "Hi,";
        }
        return arabic ? "مرحباً " + name + "،" : "Hi " + name + ",";
    }

    private static String reference(Notification notification) {
        String rideId = notification.getRideId() == null ? "" : notification.getRideId().toString();
        return rideId.length() >= 8 ? "RCT-" + rideId.substring(0, 8).toUpperCase() : rideId;
    }
}
