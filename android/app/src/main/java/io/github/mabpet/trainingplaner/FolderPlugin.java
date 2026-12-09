package io.github.mabpet.trainingplaner;

import android.content.ContentResolver;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * The sync folder in the Android app (called from www/js/sync.js). Android's own folder
 * picker gives the app lasting access to one folder the user chooses (and nothing else);
 * no storage permission is needed. Uses only Android's DocumentsContract (no library).
 *   pick()                         open the folder picker → { uri, name } (or { uri: null })
 *   hasAccess({ uri })             is the folder still allowed and there? → { ok }
 *   list({ uri, sub })             the *.json files in a subfolder ("" = the folder itself),
 *                                  created if missing → { files: [{ name, text }] }
 *                                  (text is null for Syncthing conflict copies)
 *   read({ uri, path })            a file's text, or null if it is missing → { text }
 *   write({ uri, path, text })     write a file (created if missing, replaced otherwise)
 * A path is "file" or "subfolder/file".
 */
@CapacitorPlugin(name = "Folder")
public class FolderPlugin extends Plugin {

    private static final int ACCESS =
        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    // One entry of a folder
    private static class Entry {
        String id, name, mime;
        Entry(String id, String name, String mime) { this.id = id; this.name = name; this.mime = mime; }
        boolean isFolder() { return Document.MIME_TYPE_DIR.equals(mime); }
    }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(ACCESS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        JSObject answer = new JSObject();
        Intent data = result.getData();
        if (data == null || data.getData() == null) {
            answer.put("uri", null); // the user closed the picker
            call.resolve(answer);
            return;
        }
        try {
            Uri tree = data.getData();
            ContentResolver resolver = getContext().getContentResolver();
            // forget folders chosen before, keep the access to this one after a restart
            for (UriPermission old : resolver.getPersistedUriPermissions()) {
                if (!old.getUri().equals(tree)) resolver.releasePersistableUriPermission(old.getUri(), ACCESS);
            }
            resolver.takePersistableUriPermission(tree, ACCESS);
            answer.put("uri", tree.toString());
            answer.put("name", folderName(tree));
            call.resolve(answer);
        } catch (Exception e) {
            call.reject(message(e, "Cannot use this folder"));
        }
    }

    @PluginMethod
    public void hasAccess(PluginCall call) {
        boolean ok = false;
        try {
            Uri tree = Uri.parse(call.getString("uri", ""));
            for (UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
                if (p.getUri().equals(tree) && p.isReadPermission() && p.isWritePermission()) ok = true;
            }
            if (ok) children(tree, rootId(tree)); // throws if the folder is gone
        } catch (Exception e) {
            ok = false;
        }
        JSObject answer = new JSObject();
        answer.put("ok", ok);
        call.resolve(answer);
    }

    @PluginMethod
    public void list(PluginCall call) {
        try {
            Uri tree = Uri.parse(call.getString("uri"));
            String dir = subfolder(tree, call.getString("sub", ""), true);
            JSArray files = new JSArray();
            for (Entry entry : children(tree, dir)) {
                if (entry.isFolder() || entry.name == null || !entry.name.endsWith(".json")) continue;
                JSObject item = new JSObject();
                item.put("name", entry.name);
                item.put("text", entry.name.contains(".sync-conflict-") ? null : readText(tree, entry.id));
                files.put(item);
            }
            JSObject answer = new JSObject();
            answer.put("files", files);
            call.resolve(answer);
        } catch (Exception e) {
            call.reject(message(e, "Cannot read the sync folder"));
        }
    }

    @PluginMethod
    public void read(PluginCall call) {
        try {
            Uri tree = Uri.parse(call.getString("uri"));
            String[] parts = splitPath(call.getString("path", ""));
            String dir = subfolder(tree, parts[0], false);
            Entry file = dir == null ? null : find(tree, dir, parts[1]);
            JSObject answer = new JSObject();
            answer.put("text", file != null && !file.isFolder() ? readText(tree, file.id) : null);
            call.resolve(answer);
        } catch (Exception e) {
            call.reject(message(e, "Cannot read the file"));
        }
    }

    @PluginMethod
    public void write(PluginCall call) {
        try {
            Uri tree = Uri.parse(call.getString("uri"));
            String[] parts = splitPath(call.getString("path", ""));
            String dir = subfolder(tree, parts[0], true);
            Entry file = find(tree, dir, parts[1]);
            Uri fileUri;
            if (file != null) {
                fileUri = DocumentsContract.buildDocumentUriUsingTree(tree, file.id);
            } else {
                String type = parts[1].endsWith(".ics") ? "text/calendar" : "application/json";
                fileUri = DocumentsContract.createDocument(getContext().getContentResolver(),
                    DocumentsContract.buildDocumentUriUsingTree(tree, dir), type, parts[1]);
                if (fileUri == null) throw new Exception("Cannot create " + parts[1]);
            }
            // "wt" = write and cut off what was there before
            try (OutputStream out = getContext().getContentResolver().openOutputStream(fileUri, "wt")) {
                out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(message(e, "Cannot write the file"));
        }
    }

    // ---------- helpers ----------

    private String rootId(Uri tree) {
        return DocumentsContract.getTreeDocumentId(tree);
    }

    private String folderName(Uri tree) {
        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, rootId(tree));
        try (Cursor c = getContext().getContentResolver().query(doc,
                new String[] { Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception ignored) {
            // fall through
        }
        return "Folder";
    }

    // Everything directly inside the folder with this document id
    private List<Entry> children(Uri tree, String parentId) throws Exception {
        Uri uri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        String[] columns = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE };
        List<Entry> list = new ArrayList<>();
        try (Cursor c = getContext().getContentResolver().query(uri, columns, null, null, null)) {
            if (c == null) throw new Exception("The sync folder is not there any more");
            while (c.moveToNext()) list.add(new Entry(c.getString(0), c.getString(1), c.getString(2)));
        }
        return list;
    }

    private Entry find(Uri tree, String parentId, String name) throws Exception {
        for (Entry entry : children(tree, parentId)) {
            if (name.equals(entry.name)) return entry;
        }
        return null;
    }

    // The document id of a subfolder ("" = the sync folder itself); null if missing and !create
    private String subfolder(Uri tree, String sub, boolean create) throws Exception {
        String root = rootId(tree);
        if (sub == null || sub.isEmpty()) return root;
        Entry dir = find(tree, root, sub);
        if (dir != null && dir.isFolder()) return dir.id;
        if (!create) return null;
        Uri made = DocumentsContract.createDocument(getContext().getContentResolver(),
            DocumentsContract.buildDocumentUriUsingTree(tree, root), Document.MIME_TYPE_DIR, sub);
        if (made == null) throw new Exception("Cannot create the folder " + sub);
        return DocumentsContract.getDocumentId(made);
    }

    // "session/abc.json" → { "session", "abc.json" }, "x.ics" → { "", "x.ics" }
    private String[] splitPath(String path) {
        int slash = path.lastIndexOf('/');
        if (slash < 0) return new String[] { "", path };
        return new String[] { path.substring(0, slash), path.substring(slash + 1) };
    }

    private String readText(Uri tree, String id) throws Exception {
        Uri uri = DocumentsContract.buildDocumentUriUsingTree(tree, id);
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) > 0) bytes.write(buffer, 0, n);
            return bytes.toString("UTF-8");
        }
    }

    private String message(Exception e, String fallback) {
        return e.getMessage() != null ? e.getMessage() : fallback;
    }
}
