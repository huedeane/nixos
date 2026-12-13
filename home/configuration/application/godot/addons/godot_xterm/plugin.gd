@tool
extends EditorPlugin

var pty_supported := (
	OS.get_name() in ["Linux", "FreeBSD", "NetBSD", "OpenBSD", "BSD", "macOS", "Windows"]
)
var asciicast_import_plugin
var xrdb_import_plugin
var terminal_panel: Control
var terminal_dock: Control


func _enter_tree():
	asciicast_import_plugin = preload("./import_plugins/asciicast_import_plugin.gd").new()
	add_import_plugin(asciicast_import_plugin)

	xrdb_import_plugin = preload("./import_plugins/xrdb_import_plugin.gd").new()
	add_import_plugin(xrdb_import_plugin)

	var asciicast_script = preload("./resources/asciicast.gd")
	add_custom_type("Asciicast", "Animation", asciicast_script, null)

	if pty_supported:
		terminal_panel = preload("./editor_plugins/terminal/terminal_panel.tscn").instantiate()
		terminal_panel.editor_plugin = self
		terminal_panel.editor_interface = get_editor_interface()
		# Godot 4.8+ docks can sit in the main screen next to 2D / 3D / Script; looked up by name so older versions still parse
		if ClassDB.class_exists("EditorDock"):
			terminal_dock = ClassDB.instantiate("EditorDock")
			terminal_dock.title = "Script"
			terminal_dock.layout_key = "GodotXtermTerminal"
			# Takes over the closed Script dock's editor icon
			terminal_dock.icon_name = "Script"
			terminal_dock.available_layouts = 15
			terminal_dock.default_slot = ClassDB.class_get_integer_constant("EditorDock", "DOCK_SLOT_MAIN_SCREEN")
			terminal_dock.add_child(terminal_panel)
			terminal_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
			terminal_panel.dock = terminal_dock
			add_dock(terminal_dock)
		else:
			add_control_to_bottom_panel(terminal_panel, "Terminal")
		_use_nvim_for_scripts()
		_start_reload_watch()
		_hide_builtin_editors.call_deferred()
		# The saved dock layout loads after plugins, so the tab is moved once the editor has settled
		get_tree().create_timer(1.0).timeout.connect(_move_tab_after_3d)


# Scripts open in nvim in the Terminal tab (Godot runs open-in-nvim.sh as its external editor)
func _use_nvim_for_scripts():
	var settings := get_editor_interface().get_editor_settings()
	settings.set_setting("text_editor/external/use_external_editor", true)
	settings.set_setting("text_editor/external/exec_path", ProjectSettings.globalize_path("res://addons/godot_xterm/open-in-nvim.sh"))
	settings.set_setting("text_editor/external/exec_flags", "{file} {line} {col}")


# Godot only rescans files when its window regains focus, which never happens while typing in the Terminal tab,
# so shaders and GDScript saved from nvim are checked once a second and reloaded when they change on disk
const WATCHED := ["gdshader", "gdshaderinc", "gd"]
var _reload_timer: Timer
var _mtimes := {}


func _start_reload_watch():
	_reload_timer = Timer.new()
	_reload_timer.wait_time = 1.0
	_reload_timer.timeout.connect(_check_for_changes)
	add_child(_reload_timer)
	_reload_timer.start()


func _check_for_changes():
	var root := EditorInterface.get_resource_filesystem().get_filesystem()
	if root:
		_check_dir(root)


func _check_dir(dir: EditorFileSystemDirectory):
	for i in dir.get_file_count():
		var path := dir.get_file_path(i)
		if path.get_extension() not in WATCHED:
			continue
		var mtime := FileAccess.get_modified_time(path)
		var known = _mtimes.get(path)
		_mtimes[path] = mtime
		if known != null and mtime != known:
			_reload(path)
	for i in dir.get_subdir_count():
		var sub := dir.get_subdir(i)
		if not sub.get_path().begins_with("res://.godot"):
			_check_dir(sub)


func _reload(path: String):
	if not ResourceLoader.has_cached(path):
		EditorInterface.get_resource_filesystem().update_file(path)
		return
	var text := FileAccess.get_file_as_string(path)
	var res = load(path)
	if res is Shader or res is ShaderInclude:
		if res.code != text:
			res.code = text
	elif res is Script:
		if res.source_code != text:
			res.source_code = text
			res.reload(true)
	EditorInterface.get_resource_filesystem().update_file(path)


# Godot's Script and Shader Editor docks stay closed (the terminal tab replaces them), except for what nvim can't edit:
# scripts/shaders embedded in a scene or resource file, and visual shaders
var _builtin_docks := {} # icon name -> EditorDock
var _allow_dock := {} # icon name -> true while editing something only that dock can handle


# Puts the terminal's main screen tab right after 3D, where the Script tab was
func _move_tab_after_3d():
	if not terminal_dock or not terminal_dock.get_parent():
		return
	var tabs := terminal_dock.get_parent()
	for child in tabs.get_children():
		if child.is_class("EditorDock") and child.get_icon_name() == "3D":
			tabs.move_child(terminal_dock, child.get_index() + (0 if terminal_dock.get_index() < child.get_index() else 1))
			return


func _hide_builtin_editors():
	_find_builtin_docks(EditorInterface.get_base_control())
	for icon in _builtin_docks:
		var dock: Node = _builtin_docks[icon]
		dock.opened.connect(_on_builtin_dock_opened.bind(icon))
		_on_builtin_dock_opened(icon)


func _find_builtin_docks(node: Node):
	if node.is_class("EditorDock") and node != terminal_dock and node.get_icon_name() in ["Script", "ShaderDock"]:
		_builtin_docks[node.get_icon_name()] = node
	for child in node.get_children(true):
		_find_builtin_docks(child)


func _on_builtin_dock_opened(icon: String):
	# Deferred so _edit has already said whether this dock is needed for the current object
	_close_builtin_dock.call_deferred(icon)


func _close_builtin_dock(icon: String):
	if _allow_dock.get(icon, false) or not is_instance_valid(_builtin_docks.get(icon)):
		return
	var was_open: bool = _builtin_docks[icon].is_visible_in_tree()
	_builtin_docks[icon].close()
	if was_open and terminal_dock:
		terminal_dock.make_visible()


func _restore_builtin_editors():
	for icon in _builtin_docks:
		var dock: Node = _builtin_docks[icon]
		if is_instance_valid(dock):
			dock.opened.disconnect(_on_builtin_dock_opened)
			dock.open()
	_builtin_docks.clear()


func _is_external_file(res: Resource) -> bool:
	return not res.resource_path.is_empty() and not res.resource_path.contains("::")


func _handles(object):
	return pty_supported and (object is Script or object is Shader or object is ShaderInclude)


func _edit(object):
	if not object:
		return
	if object is Script:
		# Godot already sends file scripts to open-in-nvim.sh as its external editor
		_allow_dock["Script"] = not _is_external_file(object)
		if _allow_dock["Script"]:
			return
	else:
		_allow_dock["ShaderDock"] = object is VisualShader or not _is_external_file(object)
		if _allow_dock["ShaderDock"]:
			return
		OS.create_process(ProjectSettings.globalize_path("res://addons/godot_xterm/open-in-nvim.sh"), [ProjectSettings.globalize_path(object.resource_path)])
	# A dock left open by an earlier embedded script/shader closes once a file is opened again
	_close_builtin_dock("Script" if object is Script else "ShaderDock")
	if terminal_dock:
		terminal_dock.make_visible()


func _exit_tree():
	_restore_builtin_editors()
	if _reload_timer:
		_reload_timer.queue_free()
		_reload_timer = null
	remove_import_plugin(asciicast_import_plugin)
	asciicast_import_plugin = null

	remove_import_plugin(xrdb_import_plugin)
	xrdb_import_plugin = null

	remove_custom_type("Asciicast")

	if pty_supported:
		if terminal_dock:
			remove_dock(terminal_dock)
			terminal_dock.free()
		else:
			remove_control_from_bottom_panel(terminal_panel)
			terminal_panel.free()
