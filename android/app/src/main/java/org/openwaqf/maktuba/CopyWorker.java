package org.openwaqf.maktuba;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileInputStream;

/**
 * Throwaway test: copies the record file into the chosen folder while the app is closed,
 * and notes what happened so the test page can show it later.
 */
public class CopyWorker extends Worker {

    public CopyWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        String line;
        try {
            File f = new File(new File(ctx.getFilesDir(), "record"), "maktuba.mkt");
            byte[] all = new byte[(int) f.length()];
            try (FileInputStream in = new FileInputStream(f)) {
                int off = 0, n;
                while (off < all.length && (n = in.read(all, off, all.length - off)) > 0) off += n;
            }
            JSObject r = SpikePlugin.writeCopyTo(ctx, "maktuba-copy.mkt", all);
            line = (r.has("error") ? "FAILED " + r.getString("error") : "ok=" + r.optBoolean("ok") + " in " + r.optLong("ms") + " ms");
        } catch (Exception e) {
            line = "FAILED " + e;
        }
        SharedPreferences p = ctx.getSharedPreferences("spike", Context.MODE_PRIVATE);
        String entry = new java.util.Date() + " (planned +" + getInputData().getInt("planned", 0) + " min): " + line;
        p.edit().putString("bgLog", p.getString("bgLog", "") + entry + "\n").commit();
        return Result.success();
    }
}
