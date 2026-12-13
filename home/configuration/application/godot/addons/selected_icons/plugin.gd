@tool
extends EditorPlugin

# Icons in selected editor tree rows (FileSystem, Scene, ...) take the selected text colour; the theme has no setting for it

const ORIGINAL := &"_selected_icons_original"

var _trees: Array[Tree] = []
var _tinted := {} # Tree -> Array[TreeItem]


func _enter_tree():
	_watch(EditorInterface.get_base_control())
	get_tree().node_added.connect(_on_node_added)


func _exit_tree():
	get_tree().node_added.disconnect(_on_node_added)
	for tree in _trees:
		if is_instance_valid(tree):
			tree.draw.disconnect(tree.get_meta(&"_selected_icons_cb"))
			tree.remove_meta(&"_selected_icons_cb")
			_restore(tree, [])
	_trees.clear()
	_tinted.clear()


func _on_node_added(node: Node):
	if node is Tree and EditorInterface.get_base_control().is_ancestor_of(node):
		_add(node)


func _watch(node: Node):
	if node is Tree:
		_add(node)
	for child in node.get_children(true):
		_watch(child)


func _add(tree: Tree):
	if tree in _trees:
		return
	_trees.append(tree)
	_tinted[tree] = []
	# Selection can change without a signal (rebuilds, keyboard), so recheck after each redraw
	var cb := _queue_update.bind(tree)
	tree.set_meta(&"_selected_icons_cb", cb)
	tree.draw.connect(cb)
	tree.tree_exiting.connect(func(): _trees.erase(tree); _tinted.erase(tree), CONNECT_ONE_SHOT)


func _queue_update(tree: Tree):
	if not tree.has_meta(&"_selected_icons_queued"):
		tree.set_meta(&"_selected_icons_queued", true)
		_update.call_deferred(tree)


func _update(tree: Tree):
	if not is_instance_valid(tree):
		return
	tree.remove_meta(&"_selected_icons_queued")
	var tint := tree.get_theme_color(&"font_selected_color")
	var selected: Array[TreeItem] = []
	var item := tree.get_next_selected(null)
	while item:
		selected.append(item)
		for col in tree.columns:
			if item.is_selected(col) and item.get_icon(col):
				if not item.has_meta(ORIGINAL):
					item.set_meta(ORIGINAL, item.get_icon_modulate(col))
				item.set_icon_modulate(col, tint)
		item = tree.get_next_selected(item)
	_restore(tree, selected)
	_tinted[tree] = selected


func _restore(tree: Tree, keep: Array):
	for item in _tinted.get(tree, []):
		if is_instance_valid(item) and item not in keep and item.has_meta(ORIGINAL):
			for col in tree.columns:
				if item.get_icon(col):
					item.set_icon_modulate(col, item.get_meta(ORIGINAL))
			item.remove_meta(ORIGINAL)
