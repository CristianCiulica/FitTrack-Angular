package com.fittrack.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class FoodCodeTest {
    @Test public void extractsOnlyProductCode() {
        assertEquals("09506000134352", FoodCode.extract("https://id.gs1.org/01/09506000134352/10/LOT?21=123"));
        assertEquals("09506000134352", FoodCode.extract("]d2010950600013435217270501"));
        assertEquals("12345678", FoodCode.extract("12345678"));
        assertNull(FoodCode.extract("https://example.com/?path=/01/09506000134352"));
        assertNull(FoodCode.extract("0109506000134353"));
        assertNull(FoodCode.extract(null));
    }
}
