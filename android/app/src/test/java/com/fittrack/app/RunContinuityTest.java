package com.fittrack.app;

import static org.junit.Assert.*;
import org.junit.Test;

public class RunContinuityTest {
    @Test public void accumulatesOneSplitPerKilometreWithoutGpsGaps() {
        int splits = 0;
        double metres = 0;
        for (int i = 0; i < 1000; i++) {
            double segment = i == 500 ? 300 : 7;
            if (!RunTrackingMath.acceptSegment(segment, 2, 5)) continue;
            double crossing = RunTrackingMath.crossingTime(metres, segment, splits, 2*i, 2*i+2);
            if (Double.isFinite(crossing)) {
                assertTrue(crossing >= 2*i && crossing <= 2*i+2);
                splits++;
            }
            metres += segment;
        }
        assertEquals(6993, metres, 0.001);
        assertEquals(6, splits);
    }
}
