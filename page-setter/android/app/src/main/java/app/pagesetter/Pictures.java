package app.pagesetter;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.pdf.PdfRenderer;
import android.media.ExifInterface;
import android.os.ParcelFileDescriptor;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;

/** Photos, and the pages of a PDF, as pictures that go to the AI with a question: no larger than it looks at them. */
final class Pictures {
    private static final int LARGE = 1700;                                      // px of the longer side: small print can still be read
    private Pictures() { }

    private static String address(Bitmap b) {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 82, o);
        b.recycle();
        return "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
    }

    /** A photo, turned as it was taken. */
    static String photo(File f) throws IOException {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(f.getPath(), o);
        int large = Math.max(o.outWidth, o.outHeight);
        if (large <= 0) throw new IOException("photo nahi khuli");
        o.inJustDecodeBounds = false;
        for (o.inSampleSize = 1; large / (o.inSampleSize * 2) >= LARGE;) o.inSampleSize *= 2;
        Bitmap b = BitmapFactory.decodeFile(f.getPath(), o);
        if (b == null) throw new IOException("photo nahi khuli");
        int turn = 0;
        try { int way = new ExifInterface(f.getPath()).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1); turn = way == ExifInterface.ORIENTATION_ROTATE_90 ? 90 : way == ExifInterface.ORIENTATION_ROTATE_180 ? 180 : way == ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0; } catch (IOException e) { /* a kind that does not say it */ }
        float by = Math.min(1f, (float) LARGE / Math.max(b.getWidth(), b.getHeight()));
        int w = Math.max(1, Math.round(b.getWidth() * by)), h = Math.max(1, Math.round(b.getHeight() * by));
        Bitmap to = Bitmap.createBitmap(turn % 180 == 0 ? w : h, turn % 180 == 0 ? h : w, Bitmap.Config.ARGB_8888);
        Matrix m = new Matrix();
        m.postScale((float) w / b.getWidth(), (float) h / b.getHeight()); m.postTranslate(-w / 2f, -h / 2f); m.postRotate(turn); m.postTranslate(to.getWidth() / 2f, to.getHeight() / 2f);
        Canvas c = new Canvas(to);
        c.drawColor(Color.WHITE);                                               // where it is clear
        c.drawBitmap(b, m, new Paint(Paint.FILTER_BITMAP_FLAG));
        b.recycle();
        return address(to);
    }

    /** What is done with a PDF that is open. */
    private interface Work<T> { T with(PdfRenderer all) throws IOException; }

    private static <T> T pdf(File f, Work<T> work) throws IOException {
        try (ParcelFileDescriptor p = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY); PdfRenderer all = new PdfRenderer(p)) { return work.with(all); }
        catch (SecurityException e) { throw new IOException("PDF par password laga hai"); }
        catch (IOException e) { throw new IOException("PDF nahi khuli", e); }
    }

    /** How many pages it has. */
    static int pages(File f) throws IOException { return pdf(f, PdfRenderer::getPageCount); }

    /** One of its pages, from 0 on. */
    static String page(File f, int n) throws IOException {
        return pdf(f, all -> {
            try (PdfRenderer.Page p = all.openPage(n)) {
                float by = (float) LARGE / Math.max(p.getWidth(), p.getHeight());
                Bitmap b = Bitmap.createBitmap(Math.max(1, Math.round(p.getWidth() * by)), Math.max(1, Math.round(p.getHeight() * by)), Bitmap.Config.ARGB_8888);
                b.eraseColor(Color.WHITE);
                p.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                return address(b);
            }
        });
    }
}
