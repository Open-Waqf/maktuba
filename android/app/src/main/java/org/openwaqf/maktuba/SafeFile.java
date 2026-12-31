package org.openwaqf.maktuba;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;

/**
 * Writes a file so that it is always the old one or the new one, never a half. The new content goes
 * to "<name>.new", is forced to the disk, then takes the place of the old file in one step. If the
 * app is killed at any moment, the old file is still there, whole.
 */
final class SafeFile {

    static final String NEW = ".new";

    static final String ASIDE = ".damaged";

    private SafeFile() {}

    static void write(File target, byte[] bytes) throws IOException {
        File folder = target.getParentFile();
        if (folder == null || (!folder.isDirectory() && !folder.mkdirs())) {
            throw new IOException("No folder for " + target.getName());
        }
        File fresh = new File(folder, target.getName() + NEW);
        try (FileOutputStream out = new FileOutputStream(fresh)) {
            out.write(bytes);
            out.getFD().sync();
        }
        Files.move(
            fresh.toPath(),
            target.toPath(),
            StandardCopyOption.ATOMIC_MOVE,
            StandardCopyOption.REPLACE_EXISTING
        );
        // The new name must be on the disk too, before anyone is told "saved".
        try (FileChannel names = FileChannel.open(folder.toPath(), StandardOpenOption.READ)) {
            names.force(true);
        } catch (IOException e) {
            // Some file systems refuse this for a folder. The file itself is already safe.
        }
    }

    /**
     * The same, for a file that only ever grows, such as the record. Fewer bytes than what is there
     * means the caller did not see the file that is there: it is left as it is.
     */
    static void grow(File target, byte[] bytes) throws IOException {
        if (target.isFile() && bytes.length < target.length()) throw new IOException("Shorter than what is there");
        write(target, bytes);
    }

    /**
     * Moves a file out of the way under a name of its own, "<name>.damaged" or the next free one, and
     * says which. Nothing of it is changed or deleted. Null when there is no such file.
     */
    static File aside(File target) throws IOException {
        if (!target.isFile()) return null;
        File to = new File(target.getPath() + ASIDE);
        for (int n = 2; to.exists(); n++) to = new File(target.getPath() + ASIDE + "-" + n);
        Files.move(target.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE);
        return to;
    }

    /** The whole file, or null when there is none. A leftover "<name>.new" is never read. */
    static byte[] read(File file) throws IOException {
        return file.isFile() ? Files.readAllBytes(file.toPath()) : null;
    }
}
