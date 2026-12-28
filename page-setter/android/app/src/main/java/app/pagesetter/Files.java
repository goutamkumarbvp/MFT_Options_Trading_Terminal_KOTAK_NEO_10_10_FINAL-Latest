package app.pagesetter;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/** The app's own folder, and the files in it for the apps that the user sends them to: content://app.pagesetter.files/(its path here)/(its name there). */
public class Files extends ContentProvider {
    /** A file of the app's folder. Nothing outside of that can be named. */
    static File my(Context c, String name) throws IOException {
        File root = new File(c.getFilesDir(), "my").getCanonicalFile(), f = new File(root, name).getCanonicalFile();
        if (!f.getPath().startsWith(root.getPath() + "/")) throw new IOException("no such file");
        return f;
    }

    static Uri uri(String file, String name) { return new Uri.Builder().scheme("content").authority("app.pagesetter.files").appendPath(file).appendPath(name).build(); }

    private File file(Uri u) throws FileNotFoundException {
        try { return my(getContext(), u.getPathSegments().get(0)); } catch (IOException | RuntimeException e) { throw new FileNotFoundException("" + u); }
    }

    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.parseMode(mode)); }
    @Override public String getType(Uri u) { return Bridge.type(u.getLastPathSegment()); }

    @Override public Cursor query(Uri u, String[] columns, String where, String[] args, String order) {
        if (columns == null) columns = new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
        MatrixCursor all = new MatrixCursor(columns, 1);
        MatrixCursor.RowBuilder row = all.newRow();
        try { for (String c : columns) row.add(c.equals(OpenableColumns.DISPLAY_NAME) ? u.getLastPathSegment() : c.equals(OpenableColumns.SIZE) ? (Object) file(u).length() : null); } catch (FileNotFoundException e) { return null; }
        return all;
    }

    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String where, String[] args) { return 0; }
    @Override public int update(Uri u, ContentValues v, String where, String[] args) { return 0; }
}
