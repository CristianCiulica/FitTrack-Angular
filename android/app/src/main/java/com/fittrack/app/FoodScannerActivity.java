package com.fittrack.app;

import android.content.Intent;
import android.media.Image;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Size;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ExperimentalGetImage;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.core.resolutionselector.ResolutionSelector;
import androidx.camera.core.resolutionselector.ResolutionStrategy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScannerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class FoodScannerActivity extends AppCompatActivity {
    @Override protected void attachBaseContext(android.content.Context base) {
        super.attachBaseContext(FitTrackLocale.localized(base));
    }

    static final int RESULT_CAMERA_UNAVAILABLE = RESULT_FIRST_USER;
    private final ExecutorService analyzerExecutor = Executors.newSingleThreadExecutor();
    private BarcodeScanner scanner;
    private ImageAnalysis analysis;
    private volatile long nextAnalysisTime;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().getDecorView().setBackgroundColor(0xFF08090A);
        setContentView(R.layout.activity_food_scanner);

        WindowInsetsControllerCompat bars =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.scanner_controls), (view, insets) -> {
            var safe = insets.getInsetsIgnoringVisibility(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float dp = getResources().getDisplayMetrics().density;
            int edge = Math.round(14 * dp);
            int top = Math.round(view.getRootView().getHeight() * .096f - 24 * dp);
            view.setPadding(safe.left + edge, Math.max(safe.top, top), safe.right + edge, 0);
            return insets;
        });
        findViewById(R.id.scanner_close).setOnClickListener(view -> finish());

        scanner = BarcodeScanning.getClient(new BarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8,
                Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E, Barcode.FORMAT_ITF, Barcode.FORMAT_CODE_128,
                Barcode.FORMAT_QR_CODE, Barcode.FORMAT_DATA_MATRIX)
            .build());
        PreviewView view = findViewById(R.id.scanner_preview);
        view.setImplementationMode(PreviewView.ImplementationMode.PERFORMANCE);
        var cameraProvider = ProcessCameraProvider.getInstance(this);
        cameraProvider.addListener(() -> {
            if (isFinishing() || isDestroyed()) return;
            try {
                Preview preview = new Preview.Builder().build();
                preview.setSurfaceProvider(view.getSurfaceProvider());
                analysis = new ImageAnalysis.Builder()
                    .setResolutionSelector(new ResolutionSelector.Builder()
                        .setResolutionStrategy(new ResolutionStrategy(new Size(1280, 720),
                            ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER))
                        .build())
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build();
                analysis.setAnalyzer(analyzerExecutor, this::readBarcode);
                var camera = cameraProvider.get().bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis);
                if (camera.getCameraInfo().hasFlashUnit()) {
                    android.widget.ImageButton torch = findViewById(R.id.scanner_torch);
                    torch.setVisibility(android.view.View.VISIBLE);
                    var state = camera.getCameraInfo().getTorchState();
                    state.observe(this, value -> {
                        boolean enabled = Integer.valueOf(androidx.camera.core.TorchState.ON).equals(value);
                        torch.setActivated(enabled);
                        torch.setColorFilter(enabled ? 0xFF087FF5 : 0xFFFFFFFF);
                        torch.setContentDescription(getString(enabled
                            ? R.string.scanner_torch_off : R.string.scanner_torch_on));
                    });
                    torch.setOnClickListener(v -> camera.getCameraControl().enableTorch(
                        !Integer.valueOf(androidx.camera.core.TorchState.ON).equals(state.getValue())));
                }
            } catch (Exception error) {
                setResult(RESULT_CAMERA_UNAVAILABLE);
                finish();
            }
        }, ContextCompat.getMainExecutor(this));
    }

    @OptIn(markerClass = ExperimentalGetImage.class)
    private void readBarcode(ImageProxy frame) {
        long now = SystemClock.elapsedRealtime();
        Image image = frame.getImage();
        if (image == null || now < nextAnalysisTime) {
            frame.close();
            return;
        }
        try {
            scanner.process(InputImage.fromMediaImage(image, frame.getImageInfo().getRotationDegrees()))
                .addOnCompleteListener(Runnable::run, task -> {
                    try {
                        if (!task.isSuccessful()) return;
                        for (Barcode barcode : task.getResult()) {
                            String code = FoodCode.extract(barcode.getRawValue());
                            if (code == null) continue;
                            Intent data = new Intent().putExtra("code", code)
                                .putExtra("upce", barcode.getFormat() == Barcode.FORMAT_UPC_E);
                            runOnUiThread(() -> {
                                if (isFinishing() || isDestroyed()) return;
                                findViewById(R.id.scanner_controls).performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY);
                                setResult(RESULT_OK, data);
                                finish();
                            });
                            break;
                        }
                    } finally {
                        // Give preview a break even when an individual decode runs slowly.
                        nextAnalysisTime = SystemClock.elapsedRealtime() + 250;
                        frame.close();
                    }
                });
        } catch (RuntimeException error) {
            nextAnalysisTime = SystemClock.elapsedRealtime() + 250;
            frame.close();
        }
    }

    @Override
    protected void onDestroy() {
        if (analysis != null) analysis.clearAnalyzer();
        if (scanner != null) scanner.close();
        analyzerExecutor.shutdown();
        super.onDestroy();
    }
}
