package com.ridehailing.authservice.otp;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@Getter
@RequiredArgsConstructor
public enum OtpType {

    EMAIL_VERIFICATION(
            "email-verification",
            "Verify Your Email",
            """
            <!DOCTYPE html>
            <html lang="en">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Verify Your Email</title>
            </head>
            <body style="margin:0;padding:0;background-color:#f4f6fb;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fb;padding:28px 12px;">
            <tr>
            <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e3e8f2;border-radius:16px;">
            <tr>
            <td style="padding:34px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <p style="margin:0;font-size:26px;font-weight:800;letter-spacing:-0.03em;color:#10151f;">Ry<span style="color:#2f5cf0;">d</span>e</p>
            </td>
            </tr>
            <tr>
            <td style="padding:22px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;color:#10151f;">Verify your email</h1>
            <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#4a5468;">Use this code to finish setting up your Ryde account. It works for 5 minutes.</p>
            </td>
            </tr>
            <tr>
            <td style="padding:0 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fb;border:1px solid #e3e8f2;border-radius:12px;">
            <tr>
            <td align="center" style="padding:18px 10px 18px 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:34px;font-weight:700;letter-spacing:10px;color:#10151f;"><span id="otp-code">{code}</span></td>
            </tr>
            </table>
            </td>
            </tr>
            <tr>
            <td style="padding:22px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <p style="margin:0;font-size:14px;line-height:1.55;color:#4a5468;">Type it into the app to verify your email. If you did not ask for this, you can ignore this email and your account stays as it is.</p>
            </td>
            </tr>
            <tr>
            <td style="padding:26px 32px 32px 32px;">
            <p style="margin:0;padding-top:18px;border-top:1px solid #eef1f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#8a93a6;">Ryde &middot; this code expires in 5 minutes and can only be used once.</p>
            </td>
            </tr>
            </table>
            </td>
            </tr>
            </table>
            </body>
            </html>
            """
    ),

    PASSWORD_RESET(
            "password-reset",
            "Reset Your Password",
            """
            <!DOCTYPE html>
            <html lang="en">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width,initial-scale=1">
            <title>Reset Your Password</title>
            </head>
            <body style="margin:0;padding:0;background-color:#f4f6fb;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fb;padding:28px 12px;">
            <tr>
            <td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e3e8f2;border-radius:16px;">
            <tr>
            <td style="padding:34px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <p style="margin:0;font-size:26px;font-weight:800;letter-spacing:-0.03em;color:#10151f;">Ry<span style="color:#2f5cf0;">d</span>e</p>
            </td>
            </tr>
            <tr>
            <td style="padding:22px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;color:#10151f;">Reset your password</h1>
            <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:#4a5468;">Use this code to choose a new password for your Ryde account. It works for 5 minutes.</p>
            </td>
            </tr>
            <tr>
            <td style="padding:0 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6fb;border:1px solid #e3e8f2;border-radius:12px;">
            <tr>
            <td align="center" style="padding:18px 10px 18px 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:34px;font-weight:700;letter-spacing:10px;color:#10151f;"><span id="otp-code">{code}</span></td>
            </tr>
            </table>
            </td>
            </tr>
            <tr>
            <td style="padding:22px 32px 0 32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
            <p style="margin:0;font-size:14px;line-height:1.55;color:#4a5468;">Type it into the app, then set your new password. If you did not ask for this, you can ignore this email and your password stays the same.</p>
            </td>
            </tr>
            <tr>
            <td style="padding:26px 32px 32px 32px;">
            <p style="margin:0;padding-top:18px;border-top:1px solid #eef1f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#8a93a6;">Ryde &middot; this code expires in 5 minutes and can only be used once.</p>
            </td>
            </tr>
            </table>
            </td>
            </tr>
            </table>
            </body>
            </html>
            """
    );

    private final String keyPrefix;
    private final String emailSubject;
    private final String template;
}
