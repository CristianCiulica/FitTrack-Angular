package com.fittrack.app;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;

/** Static guide over the live CameraX surface. Rebuild geometry only on resize. */
public final class ScannerGuideView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF frame = new RectF();
    private final Path shade = new Path();
    private final Path corners = new Path();
    private final float dp = getResources().getDisplayMetrics().density;
    private final String instruction = getResources().getString(R.string.scanner_instruction);
    private float textY;

    public ScannerGuideView(Context context, AttributeSet attrs) {
        super(context, attrs);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setStrokeCap(Paint.Cap.ROUND);
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        boolean shortScreen = h <= 420 * dp;
        float width = Math.min(w * .76f, Math.min(520 * dp, h * (shortScreen ? .72f : .85f)));
        float height = width * 333 / 526;
        float radius = width * 30 / 526;
        frame.set((w - width) / 2, (h - height) / 2, (w + width) / 2, (h + height) / 2);
        shade.reset();
        shade.setFillType(Path.FillType.EVEN_ODD);
        shade.addRect(0, 0, w, h, Path.Direction.CW);
        shade.addRoundRect(frame, radius, radius, Path.Direction.CW);
        corners.reset();
        float length = width * 66 / 526;
        for (int dx : new int[]{1, -1}) {
            for (int dy : new int[]{1, -1}) {
                float x = dx == 1 ? frame.left : frame.right;
                float y = dy == 1 ? frame.top : frame.bottom;
                corners.moveTo(x + dx * length, y);
                corners.lineTo(x + dx * radius, y);
                corners.quadTo(x, y, x, y + dy * radius);
                corners.lineTo(x, y + dy * length);
            }
        }
        paint.setTextSize(13 * dp * getResources().getConfiguration().fontScale);
        if (paint.measureText(instruction) > .92f * w) {
            paint.setTextSize(paint.getTextSize() * .92f * w / paint.measureText(instruction));
        }
        textY = frame.bottom + (shortScreen ? 8 : 16) * dp - paint.ascent();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0x66000000);
        canvas.drawPath(shade, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(frame.width() * 10 / 526);
        paint.setColor(0xFF078BFF);
        paint.setShadowLayer(4 * dp, 0, 0, 0x99008AFF);
        canvas.drawPath(corners, paint);
        paint.setStrokeWidth(2 * dp);
        paint.setColor(0xFF19C4FF);
        paint.setShadowLayer(7 * dp, 0, 0, 0xFF00BAFF);
        canvas.drawLine(frame.left, frame.centerY(), frame.right, frame.centerY(), paint);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xCFFFFFFF);
        paint.setShadowLayer(4 * dp, 0, dp, 0xFF000000);
        canvas.drawText(instruction, frame.centerX(), textY, paint);
        paint.clearShadowLayer();
    }
}
