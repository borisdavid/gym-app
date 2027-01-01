package io.github.borisdavid.encoreune;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.plugin.WebView;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Mise à jour sans navigateur. Les écrans (site/) se remplacent sur place : Capacitor sert le dossier noté dans ses
 * préférences, et revient de lui-même aux écrans de l'APK quand un nouvel APK est installé.
 */
final class Update {

    private static final String TRIAL = "trial";

    private Update() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE);
    }

    /** Télécharge et déballe les écrans, prêts à servir. Rend leur dossier. */
    static String web(Context c, String url, String id) throws IOException {
        if (id == null || !id.matches("[0-9a-f]{40}")) throw new IOException("version invalide");
        File root = new File(c.getFilesDir(), "web"), dir = new File(root, id), tmp = new File(root, "tmp");
        String current = prefs(c).getString(WebView.CAP_SERVER_PATH, null);
        File[] olds = root.listFiles();
        if (olds != null) for (File f : olds) if (!f.getPath().equals(current)) delete(f);
        if (!dir.exists()) {
            File zip = new File(c.getCacheDir(), "ecrans.zip");
            download(url, zip);
            unzip(zip, tmp);
            zip.delete();
            if (!new File(tmp, "index.html").isFile() || !tmp.renameTo(dir)) throw new IOException("écrans incomplets");
        }
        if (!prefs(c).edit().putString(WebView.CAP_SERVER_PATH, dir.getPath()).putBoolean(TRIAL, true).commit()) throw new IOException("préférences");
        return dir.getPath();
    }

    /** Les nouveaux écrans ont démarré : on les garde. */
    static void ready(Context c) {
        prefs(c).edit().remove(TRIAL).apply();
    }

    /** À l'ouverture : des écrans qui n'ont jamais démarré sont abandonnés pour ceux de l'APK. */
    static void check(Context c) {
        if (prefs(c).getBoolean(TRIAL, false)) prefs(c).edit().remove(TRIAL).remove(WebView.CAP_SERVER_PATH).commit();
    }

    /** Télécharge l'APK et rend la demande d'installation, qu'Android fait confirmer. */
    static Intent apk(Context c, String url) throws IOException {
        File f = new File(c.getCacheDir(), "encore-une.apk");
        download(url, f);
        Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", f);
        // Tâche à part : la fenêtre d'Android survit au remplacement de l'appli et propose de la rouvrir.
        return new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private static void download(String url, File to) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(20000);
        try {
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream(); OutputStream out = new FileOutputStream(to)) {
                copy(in, out);
            }
        } finally {
            h.disconnect();
        }
    }

    private static void unzip(File zip, File dir) throws IOException {
        String base = dir.getCanonicalPath() + File.separator;
        try (ZipInputStream in = new ZipInputStream(new FileInputStream(zip))) {
            for (ZipEntry e; (e = in.getNextEntry()) != null; ) {
                File f = new File(dir, e.getName());
                if (!(f.getCanonicalPath() + File.separator).startsWith(base)) throw new IOException("chemin interdit");
                File parent = e.isDirectory() ? f : f.getParentFile();
                if (!parent.isDirectory() && !parent.mkdirs()) throw new IOException("dossier");
                if (e.isDirectory()) continue;
                try (OutputStream out = new FileOutputStream(f)) {
                    copy(in, out);
                }
            }
        }
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
    }

    private static void delete(File f) {
        File[] in = f.listFiles();
        if (in != null) for (File x : in) delete(x);
        f.delete();
    }
}
