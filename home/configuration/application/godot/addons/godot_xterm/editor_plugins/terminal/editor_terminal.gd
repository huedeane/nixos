@tool
extends Terminal

signal exited(exit_code, signum)

var editor_settings: EditorSettings

@onready var pty = $PTY


# Catppuccin Frappe, copied from the kitty theme (home/configuration/terminal/kitty/themes/catppuccin-frappe-theme.conf)
const KITTY_COLORS := {
	"background_color": "#303446", "foreground_color": "#babbf1",
	"ansi_0_color": "#51576d", "ansi_1_color": "#e78284", "ansi_2_color": "#a6d189", "ansi_3_color": "#e5c890",
	"ansi_4_color": "#8caaee", "ansi_5_color": "#f4b8e4", "ansi_6_color": "#81c8be", "ansi_7_color": "#b5bfe2",
	"ansi_8_color": "#626880", "ansi_9_color": "#e78284", "ansi_10_color": "#a6d189", "ansi_11_color": "#e5c890",
	"ansi_12_color": "#8caaee", "ansi_13_color": "#f4b8e4", "ansi_14_color": "#81c8be", "ansi_15_color": "#a5adce",
}


# Sets terminal colors according to a dictionary that maps terminal color names
# to TextEditor theme color names.
func _set_terminal_colors(color_map: Dictionary) -> void:
	for key in color_map.keys():
		var val: String = color_map[key]
		var editor_color = editor_settings.get_setting("text_editor/theme/highlighting/%s" % val)
		var color: Color = editor_color if editor_color else Color.BLACK
		add_theme_color_override(key, color)


func _apply_font_size(font_size: int) -> void:
	add_theme_font_size_override("normal_font_size", font_size)
	add_theme_font_size_override("bold_font_size", font_size)
	add_theme_font_size_override("italics_font_size", font_size)
	add_theme_font_size_override("bold_italics_font_size", font_size)


func _set_terminal_font() -> void:
	# Try to get editor's code font and font size first.
	var editor_font = null
	# Godot 4.8 moved these settings under interface/editor/fonts/ and stores the font as a file path
	for prefix in ["interface/editor/fonts/", "interface/editor/"]:
		if editor_font == null and editor_settings.has_setting(prefix + "code_font"):
			editor_font = editor_settings.get_setting(prefix + "code_font")
		if editor_settings.has_setting(prefix + "code_font_size"):
			var editor_font_size = editor_settings.get_setting(prefix + "code_font_size")
			if editor_font_size is int:
				_apply_font_size(editor_font_size)
				break
	if editor_font is String and not editor_font.is_empty() and FileAccess.file_exists(editor_font):
		var font_file := FontFile.new()
		if font_file.load_dynamic_font(editor_font) == OK:
			editor_font = font_file

	# If we have an editor font, use it.
	if editor_font and editor_font is Font:
		add_theme_font_override("normal_font", editor_font)
		add_theme_font_override("bold_font", editor_font)
		add_theme_font_override("italics_font", editor_font)
		add_theme_font_override("bold_italics_font", editor_font)
		return

	# Fallback to bundled monospace font.
	var font_path = "res://addons/godot_xterm/themes/fonts/regular.tres"
	if ResourceLoader.exists(font_path):
		var default_font = load(font_path)
		if default_font and default_font is Font:
			add_theme_font_override("normal_font", default_font)
			add_theme_font_override("bold_font", default_font)
			add_theme_font_override("italics_font", default_font)
			add_theme_font_override("bold_italics_font", default_font)


func _ready():
	# Re-hooked on every enter so a floated dock listens to its own window
	tree_entered.connect(_hook_window)
	tree_exiting.connect(_unhook_window)
	_hook_window()
	if not editor_settings:
		return

	# Ensure monospace font is loaded for editor terminal.
	_set_terminal_font()

	# Get colors from TextEdit theme. Created using the default (Adaptive) theme
	# for reference, but will probably cause strange results if using another theme
	# better to use a dedicated terminal theme, rather than relying on this.
	_set_terminal_colors(
		{
			"background_color": "background_color",
			"foreground_color": "text_color",
			"ansi_0_color": "caret_background_color",
			"ansi_1_color": "brace_mismatch_color",
			"ansi_2_color": "gdscript/node_reference_color",
			"ansi_3_color": "executing_line_color",
			"ansi_4_color": "bookmark_color",
			"ansi_5_color": "control_flow_keyword_color",
			"ansi_6_color": "engine_type_color",
			"ansi_7_color": "comment_color",
			"ansi_8_color": "completion_background_color",
			"ansi_9_color": "keyword_color",
			"ansi_10_color": "base_type_color",
			"ansi_11_color": "string_color",
			"ansi_12_color": "function_color",
			"ansi_13_color": "gdscript/global_function_color",
			"ansi_14_color": "gdscript/function_definition_color",
			"ansi_15_color": "caret_color",
		}
	)

	# Use the kitty palette instead of colours guessed from the script editor
	for key in KITTY_COLORS:
		add_theme_color_override(key, Color(KITTY_COLORS[key]))


# The editor sometimes swallows Escape before any node sees it, so it is sent to the shell as soon as the window receives it
func _on_window_input(event: InputEvent):
	if not (_is_plain_escape(event) and event.is_pressed()):
		return
	if not has_focus():
		_esc_log("window got Escape, terminal not focused (focus: %s)" % get_viewport().gui_get_focus_owner())
		return
	_esc_log("window got Escape, sent")
	pty.write("\u001b")


func _is_plain_escape(event: InputEvent) -> bool:
	return event is InputEventKey and event.keycode == KEY_ESCAPE and not (event.ctrl_pressed or event.alt_pressed or event.shift_pressed or event.meta_pressed)


var _hooked_window: Window


func _hook_window():
	_unhook_window()
	_hooked_window = get_window()
	_hooked_window.window_input.connect(_on_window_input)


func _unhook_window():
	if is_instance_valid(_hooked_window) and _hooked_window.window_input.is_connected(_on_window_input):
		_hooked_window.window_input.disconnect(_on_window_input)
	_hooked_window = null


# Temporary: logs each Escape to /tmp/godot-xterm-escape.log to find where missing ones go
func _esc_log(msg: String):
	var f := FileAccess.open("/tmp/godot-xterm-escape.log", FileAccess.READ_WRITE if FileAccess.file_exists("/tmp/godot-xterm-escape.log") else FileAccess.WRITE)
	if f:
		f.seek_end()
		f.store_line("%s %d %s" % [Time.get_time_string_from_system(), Engine.get_process_frames(), msg])


func _input(event):
	if has_focus() and event is InputEventKey and event.is_pressed():
		# Escape was already sent from _on_window_input; keep the editor from acting on it too
		if _is_plain_escape(event):
			_esc_log("node _input reached")
			get_viewport().set_input_as_handled()
			return

		if event.ctrl_pressed and event.keycode in [KEY_PAGEUP, KEY_PAGEDOWN]:
			# Handled by switch tabs shortcut.
			return

		if event.ctrl_pressed and event.shift_pressed:
			# Not handled by terminal.
			return

		# Handle all other InputEventKey events to prevent triggering of editor
		# shortcuts when using the terminal.
		#
		# Currently the only way to get shortcuts is by calling editor_settings.get_setting("shortcuts")
		# and it returns an array that *only* contains shortcuts that have been modified from the original.
		# Once https://github.com/godotengine/godot-proposals/issues/4112 is resolved it should be possible
		# to get all shortcuts by their editor setting string as documented here:
		# https://docs.godotengine.org/en/stable/tutorials/editor/default_key_mapping.html.
		# In this case we could simply add a setting called something like "allowed shortcuts" or
		# "propagated shortcuts" consisting of an array of shortcut editor setting strings.
		# For example "editor/save_scene" which saves the scene and by default maps to 'Ctrl + S'.
		# Then any shortcut events listed here can be handled by the terminal *and* the editor.


func _on_PTY_exited(exit_code: int, signum: int):
	emit_signal("exited", exit_code, signum)
