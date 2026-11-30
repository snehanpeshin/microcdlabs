# Microfluidic Modeler beta — Quick start

1. Choose a component in the left toolbar, then click the 2D canvas to place it.
2. Select a feature on the canvas or in the project tree. Shift-click selects multiple features.
3. Edit position and dimensions in the Inspector. Values are millimetres; rotation is degrees.
4. Select one component to see its nearest connection anchors and measured gap. Green means connected at `≤ 0.25 mm`; amber means near but not connected at `0.25–3 mm`; red means the nearest anchor is farther than `3 mm`.
5. When a component is near another, choose **Auto-connect** in the canvas toolbar or **Fix now** on the validation issue to close the anchor gap exactly. **Focus** selects the affected components without changing geometry.
6. For flow estimates, select a rectangular channel and choose either flow-rate or inlet-pressure control. Enter the inlet conditions plus density and dynamic viscosity. Optional diffusivity and surface tension enable Péclet and capillary numbers.
7. The project autosaves in the current browser. Use **Save** for an explicit versioned JSON download and **Open** to restore it.
8. Choose **3D solid** to build the visible layout. Export STL in millimetres, or export SVG, PNG, or CSV from the sketch. Choose **Export → GLB solid** for a shareable 3D model. Select a rectangle, slot, or closed sketch to apply **Extrude boss**, **Extrude cut**, or **Cut through all**. Set a blind cut depth or boss height in the Inspector. Use **Stock corners** for a fillet or chamfer on the four vertical stock edges. In 2D, **Pattern** repeats your selection along an offset or around a center.

Keyboard: Escape cancels the active placement tool, Delete removes selected features, and Command/Ctrl+Z undoes. Layer visibility and locking are available in the project tree.

The fabrication profiles and design rules are editable starting assumptions, not validated manufacturing limits. The engineering panel reports reduced-order estimates, not CFD.

## First use and saving

A blank project offers setup guidance; connection and geometry validation begins after adding components. Example is optional and illustrative. Loading it into an existing design requires confirmation. Tools directory attempts to save the current 2D project before leaving. If browser storage fails, download native JSON. The original workspace remains available under **Project details → Open archived 3D workspace**.

## Drawing a 3D solid

1. Select **Sketch profile** and click the corners of a closed outline. Click **Finish sketch**, press Enter, or click the first corner again. Escape discards the unfinished outline.
2. Select the profile in the project tree. In the Inspector, choose **Boss** to add material or **Pocket** to remove it. Set **Depth** in millimetres. **Edit corners** changes a vertex relative to the profile origin. The built-in channels, chambers, and ports use the same operations.
3. Open **3D solid**. Stock thickness and edge margin control a rectangular blank fitted to the visible features. All visible layers share its top face. A cut starts at that face, clears any boss above it, and becomes a through-cut when it reaches the bottom.
4. Drag to orbit, Shift-drag to pan, and scroll or pinch to zoom. Click a feature face to select it. The view buttons provide orthographic views and fit the whole part.
5. Choose **Export STL**. Import the file in millimetres. The mesh uses a right-handed coordinate system with positive Z above the base and sketch Y pointing down. Curves are tessellated. Stock and feature edits persist in the native JSON and can be undone.

## Geometry checks (2.1.0-beta.3)

Boundary, overlap and spacing checks use rotation-aware bounding boxes. Curves and junctions include their drawn extents; straight-channel width follows its dimension rather than a 3 mm display minimum. Boxes around rotated or curved shapes are conservative and can flag gaps that need manual review. Pairwise checks apply within each layer; this does not verify inter-layer vias or bonding. A missing layer reference is an error. Inspector area/volume values are bounding-box estimates, not exact fluid volume. Existing project geometry is retained; review and re-export older layouts because displayed straight-channel widths are now corrected.

### Radial well patterns

In **3D solid**, choose **Radial well pattern**. Enter the well count, diameter, depth, and pitch circle diameter in millimetres. Browsers with the on-device language model can draft these dimensions from a description. Review the dimensions and rotate the isolated preview. **Add wells to design** places individually editable circular chambers on a visible, unlocked layer. Undo removes the batch in one step.

**Export SolidCraft script** downloads this pattern and its own rectangular blank. To rebuild it with SolidCraft CLI 0.51.2, run `solidcraft-cli run radial-wells.solidcraft.json --json-out measurements.json`. The report includes body count, volume and bounding box.

### Draft or edit a design with Modeler AI

Open **3D solid → Modeler AI**. Describe a part on the stock or select an existing feature and ask for a change. For example, ask for a triangular raised tab with two through-holes, or a wider channel between two chambers. The assistant supports the component palette and custom closed polygon cuts and bosses on a single plate. Its prompt includes visible geometry, feature names, selected features, stock settings and design rules. Hidden layers are omitted. Drafting requires the configured AI service.

Review the proposed feature changes and rotate the solid. **Apply to sketch** adds the proposal as one undoable edit. **Cancel** discards it. The separate **Radial well pattern** command provides numerical controls and a constrained footprint optimizer.

Choose **Dimension** in 2D and select a feature. Click its length, width, or diameter label to enter a new value in millimetres. On a drawn polygon, length and width resize its local bounding box. Shift-click a second feature to edit the distance between their origins. The first feature stays fixed and the second moves along their connecting line. Undo reverses each edit.
