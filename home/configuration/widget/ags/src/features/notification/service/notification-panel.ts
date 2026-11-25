// Libraries
import GLib from "gi://GLib"

// Whether a notification's image file is still on disk
export const iconExists = (path: string) => GLib.file_test(path, GLib.FileTest.EXISTS)
