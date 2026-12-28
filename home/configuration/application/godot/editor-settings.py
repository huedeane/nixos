# Writes the Catppuccin theme, font and script colour settings into Godot's editor settings, keeping everything else
# Usage: editor-settings.py <settings.tres> <godot version, e.g. 4.8> <theme.tres> <fonts dir>
import os
import sys

settings_path, version, theme_path, fonts_dir = sys.argv[1:5]


def color(hexstr, alpha=1):
    r, g, b = (int(hexstr[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return f"Color({r:.3f}, {g:.3f}, {b:.3f}, {alpha})"


# Godot 4.8 moved the font settings under interface/editor/fonts/
major, minor = (int(x) for x in version.split(".")[:2])
fonts = "interface/editor/fonts" if (major, minor) >= (4, 8) else "interface/editor"
regular = f'"{fonts_dir}/ComicShannsMono-Regular.otf"'
bold = f'"{fonts_dir}/ComicShannsMono-Bold.otf"'

values = {
    "interface/theme/color_preset": '"Custom"',
    "interface/theme/style": '"Modern"',
    "interface/theme/spacing_preset": '"Custom"',
    "interface/theme/base_color": color("303446"),
    "interface/theme/accent_color": color("babbf1"),
    "interface/theme/contrast": "0.25",
    "interface/theme/border_size": "2",
    "interface/theme/corner_radius": "5",
    "interface/theme/draw_extra_borders": "true",
    "interface/theme/base_spacing": "4",
    "interface/theme/additional_spacing": "2",
    "interface/theme/custom_theme": f'"{theme_path}"',
    f"{fonts}/main_font": regular,
    f"{fonts}/main_font_bold": bold,
    f"{fonts}/code_font": regular,
    f"{fonts}/main_font_size": "16",
    f"{fonts}/code_font_size": "16",
    "editors/2d/viewport_border_color": color("8caaee"),
    "editors/2d/grid_color": color("babbf1", 0.07),
    # Short enough to keep up with the 165 Hz monitors (6900 skips every other frame)
    "interface/editor/timers/low_processor_mode_sleep_usec": "4000",
    # On X11 the embedded game is a floating window that Hyprland leaves behind when the columns scroll
    "run/platforms/linuxbsd/prefer_wayland": "true",
}

# Script editor colours; the "Default" preset would replace them with colours generated from the editor theme
values["text_editor/theme/color_theme"] = '"Custom"'
for key, hexstr, alpha in (
    ("symbol_color", "949cbb", 1),
    ("keyword_color", "ca9ee6", 1),
    ("control_flow_keyword_color", "ca9ee6", 1),
    ("base_type_color", "e5c890", 1),
    ("engine_type_color", "e5c890", 1),
    ("user_type_color", "e5c890", 1),
    ("comment_color", "949cbb", 1),
    ("doc_comment_color", "a5adce", 1),
    ("string_color", "a6d189", 1),
    ("background_color", "303446", 1),
    ("completion_background_color", "292c3c", 1),
    ("completion_selected_color", "414559", 1),
    ("completion_existing_color", "babbf1", 0.15),
    ("completion_font_color", "c6d0f5", 1),
    ("text_color", "c6d0f5", 1),
    ("line_number_color", "838ba7", 1),
    ("safe_line_number_color", "a6d189", 0.75),
    ("caret_color", "f2d5cf", 1),
    ("selection_color", "626880", 0.6),
    ("brace_mismatch_color", "e78284", 1),
    ("current_line_color", "414559", 0.6),
    ("line_length_guideline_color", "414559", 1),
    ("word_highlighted_color", "51576d", 0.6),
    ("number_color", "ef9f76", 1),
    ("function_color", "8caaee", 1),
    ("member_variable_color", "babbf1", 1),
    ("mark_color", "e78284", 0.3),
    ("warning_color", "e5c890", 0.15),
    ("breakpoint_color", "e78284", 1),
    ("code_folding_color", "838ba7", 1),
    ("search_result_color", "e5c890", 0.2),
):
    values[f"text_editor/theme/highlighting/{key}"] = color(hexstr, alpha)

if os.path.exists(settings_path):
    text = open(settings_path).read()
else:
    text = '[gd_resource type="EditorSettings" format=3]\n\n[resource]\n'

head, marker, rest = text.partition("[resource]\n")
if not marker:
    sys.exit(f"{settings_path}: no [resource] section, leaving it alone")

# Replace existing lines in place, then add the missing ones right after [resource]
lines, seen = [], set()
for line in rest.split("\n"):
    key = line.split(" = ", 1)[0]
    if key in values:
        line = f"{key} = {values[key]}"
        seen.add(key)
    lines.append(line)
missing = [f"{k} = {v}" for k, v in values.items() if k not in seen]
new = head + marker + "\n".join(missing + lines)

if new != text:
    os.makedirs(os.path.dirname(settings_path), exist_ok=True)
    tmp = settings_path + ".tmp"
    open(tmp, "w").write(new)
    os.replace(tmp, settings_path)
