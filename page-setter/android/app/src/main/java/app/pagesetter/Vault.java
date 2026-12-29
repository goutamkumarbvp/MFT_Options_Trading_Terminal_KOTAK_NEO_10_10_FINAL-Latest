package app.pagesetter;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.GCMParameterSpec;

/** Keeps a text that nobody else is to read, encrypted with a key that never leaves the phone. */
final class Vault {
    private static final String STORE = "AndroidKeyStore", NAME = "account", WAY = "AES/GCM/NoPadding";
    private static final int FRONT = 12;                                        // the bytes before the text that make each time another one

    private final File file;
    Vault(Context app) { file = new File(app.getFilesDir(), "chatgpt.dat"); }

    private static Key key(boolean make) throws GeneralSecurityException, IOException {
        KeyStore all = KeyStore.getInstance(STORE);
        all.load(null);
        Key k = all.getKey(NAME, null);
        if (k != null || !make) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        g.init(new KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }

    /** What was kept, or null: also when the phone has lost the key, as some do after an update. Then the user signs in again. */
    String load() {
        if (!file.exists()) return null;
        try (InputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0;) o.write(b, 0, n);
            byte[] all = o.toByteArray();
            Cipher c = Cipher.getInstance(WAY);
            c.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, all, 0, FRONT));
            return new String(c.doFinal(all, FRONT, all.length - FRONT), "UTF-8");
        } catch (GeneralSecurityException | IOException | RuntimeException e) { Log.w("PageSetter", e); return null; }
    }

    /** When it cannot be kept, it is known until the app ends. */
    void keep(String text) {
        try {
            Cipher c = Cipher.getInstance(WAY);
            c.init(Cipher.ENCRYPT_MODE, key(true));
            File beside = new File(file.getPath() + ".new");
            try (FileOutputStream o = new FileOutputStream(beside)) { o.write(c.getIV()); o.write(c.doFinal(text.getBytes("UTF-8"))); o.getFD().sync(); }
            if (!beside.renameTo(file)) throw new IOException("not renamed");
        } catch (GeneralSecurityException | IOException | RuntimeException e) { Log.w("PageSetter", e); }
    }
}
