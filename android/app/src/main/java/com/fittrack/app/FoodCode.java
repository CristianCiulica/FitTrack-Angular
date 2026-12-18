package com.fittrack.app;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class FoodCode {
    private static final Pattern CODE = Pattern.compile("[0-9]{8}|[0-9]{12,14}");
    private static final Pattern LINK = Pattern.compile(
        "^https?://[^/?#\\s]+(?:/[^/?#\\s]+)*/01/([0-9]{14})(?=[/?#]|$)", Pattern.CASE_INSENSITIVE);
    private static final Pattern ELEMENT = Pattern.compile(
        "^(?:\\](?:C1|d2|Q3)|\\x1d)?(?:01|\\(01\\))([0-9]{14})");

    // Read the GTIN locally. Never open a scanned URL or transmit lot/serial information.
    static String extract(String raw) {
        if (raw == null || raw.length() > 2048) return null;
        if (CODE.matcher(raw).matches()) return raw;
        Matcher match = LINK.matcher(raw);
        if (!match.find()) {
            match = ELEMENT.matcher(raw);
            if (!match.find()) return null;
        }
        String id = match.group(1);
        int sum = 0;
        for (int i = 0; i < id.length(); i++) sum += (id.charAt(i) - '0') * (i % 2 == 0 ? 3 : 1);
        return sum % 10 == 0 ? id : null;
    }
}
