package com.nanolink.channelanalyzer;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

@CapacitorPlugin(name = "CsvExport")
public class CsvExportPlugin extends Plugin {
    @PluginMethod
    public void saveCsv(PluginCall call) {
        String requested = call.getString("filename", "nanolink-report.csv");
        String content = call.getString("content", "");
        if (content == null || content.isEmpty()) {
            call.reject("لا توجد بيانات CSV لحفظها.");
            return;
        }
        String filename = requested == null ? "nanolink-report.csv" : requested.trim();
        filename = filename.replaceAll("[^A-Za-z0-9._-]", "_");
        if (filename.isEmpty() || filename.equals(".")) filename = "nanolink-report.csv";
        if (!filename.toLowerCase(Locale.ROOT).endsWith(".csv")) filename += ".csv";

        try {
            JSObject result = new JSObject();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "text/csv");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/NanoLink");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IOException("تعذر إنشاء ملف في مجلد التنزيلات.");
                try (OutputStream stream = resolver.openOutputStream(uri, "w")) {
                    if (stream == null) throw new IOException("تعذر فتح ملف التقرير للكتابة.");
                    stream.write(content.getBytes(StandardCharsets.UTF_8));
                } catch (Exception error) {
                    resolver.delete(uri, null, null);
                    throw error;
                }
                ContentValues publish = new ContentValues();
                publish.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, publish, null, null);
                result.put("location", "Downloads/NanoLink/" + filename);
                result.put("uri", uri.toString());
            } else {
                File external = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (external == null) throw new IOException("مساحة التخزين غير متاحة.");
                File folder = new File(external, "NanoLink");
                if (!folder.exists() && !folder.mkdirs()) throw new IOException("تعذر إنشاء مجلد التقرير.");
                File file = new File(folder, filename);
                try (FileOutputStream stream = new FileOutputStream(file)) {
                    stream.write(content.getBytes(StandardCharsets.UTF_8));
                }
                result.put("location", file.getAbsolutePath());
            }
            result.put("filename", filename);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("تعذر حفظ CSV: " + (error.getMessage() == null ? "خطأ غير معروف" : error.getMessage()));
        }
    }
}
