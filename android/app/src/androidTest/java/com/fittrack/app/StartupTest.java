package com.fittrack.app;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class StartupTest {
    @Test public void opensWithTheSelectedControlsAndLightweightPanels() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.fittrack.app", app.getPackageName());
        assertEquals(0, app.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            long deadline = SystemClock.elapsedRealtime() + 30000;
            do {
                CompletableFuture<String> result = new CompletableFuture<>();
                scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(
                    "(() => { const root = document.documentElement;" +
                    "const form = document.querySelector('.login-email-btn');" +
                    "const glass = root.dataset.renderer === 'lightweight';" +
                    "const nav = Array.from(document.querySelectorAll('ft-tab-bar .lg-tab-bar'))" +
                    ".find(el => el.getBoundingClientRect().width > 0);" +
                    "if (nav && glass && (!nav.matches('.ft-blur-tabs') || nav.querySelector('.lg-tab-bar-glass'))) return false;" +
                    "const content = form || nav || document.querySelector('.onboarding-body');" +
                    "return !!content && content.getBoundingClientRect().width > 0 && " +
                    "root.scrollWidth <= root.clientWidth + 1 && " +
                    "(root.dataset.effects === 'blur' || ['lightweight','solid'].includes(root.dataset.renderer)) && " +
                    "!document.querySelector('app-liquid-glass filter,.has-panel-lens'); })()",
                    result::complete));
                if ("true".equals(result.get(5, TimeUnit.SECONDS))) return;
                SystemClock.sleep(200);
            } while (SystemClock.elapsedRealtime() < deadline);
            fail("FitTrack did not render a usable Android screen within 30 seconds");
        }
    }
}
