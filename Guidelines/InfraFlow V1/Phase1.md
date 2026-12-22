# InfraFlow — Phase 1: Topology Engine

**Phase:** 1  
**Phase Name:** Topology Engine & Interactive Canvas  
**Document Version:** 1.0  
**Status:** Ready for Implementation  
**Project:** InfraFlow  
**Prerequisite:** Phase 0 — Project Foundation & Environment Setup

---

# 1. Objective

Build the core interactive topology engine that will serve as the primary workspace of InfraFlow.

Phase 1 focuses on implementing the visual canvas, graph interaction, node management, directional edge creation, drawing capabilities, and diagram persistence.

At the end of this phase, users must be able to:

- Open an interactive topology workspace.
- Create and manage visual topology nodes.
- Move, select, resize, and arrange nodes.
- Connect nodes using directional edges.
- Add text annotations and visual shapes.
- Draw freehand annotations.
- Navigate large diagrams using pan, zoom, and minimap.
- Undo and redo supported canvas operations.
- Save and reopen diagrams.
- Export a basic topology preview as an image if feasible within the approved implementation scope.

The topology engine must be designed as a reusable foundation for future infrastructure inventory, zone management, network connections, and visualization modes.

**Phase 1 builds the visual topology engine, not the complete infrastructure management system.**

---

# 2. Scope

## 2.1 Included

1. React Flow integration.
2. Interactive topology canvas.
3. Custom topology nodes.
4. Directional edge rendering.
5. Node creation and deletion.
6. Node selection and multi-selection.
7. Node movement and resizing.
8. Canvas pan and zoom.
9. Grid and alignment assistance.
10. Minimap.
11. SVG drawing and annotation layer.
12. Text and shape annotations.
13. Freehand drawing.
14. Undo and redo.
15. Diagram persistence.
16. Basic diagram management.
17. Context-sensitive properties panel.
18. Basic topology workspace layout.
19. Canvas interaction and persistence testing.

## 2.2 Explicitly Excluded

Do not implement the following:

- Complete infrastructure inventory.
- Server specifications and detailed infrastructure metadata.
- Infrastructure zone management.
- Network connection business management.
- Protocol and port management.
- ICMP testing.
- TCP connectivity testing.
- PAM manual test recording.
- Test history.
- Server availability status.
- Connection verification status.
- Infrastructure discovery.
- Multiple visualization modes.
- Advanced diagram export and printing.
- Cloud synchronization.
- Multi-user collaboration.
- Authentication.

These features belong to later phases.

---

# 3. Technology Requirements

Use the approved technology stack.

| Technology | Responsibility |
|---|---|
| React 19+ | Frontend framework |
| TypeScript | Static typing |
| React Flow (`@xyflow/react`) | Graph and topology engine |
| SVG | Custom drawing and annotation layer |
| Zustand | Canvas interaction state |
| TanStack Query | Backend diagram data |
| FastAPI | Diagram API |
| SQLAlchemy | Diagram persistence |
| SQLite | Persistent storage |
| Alembic | Database migrations |
| Tailwind CSS | Styling |
| shadcn/ui | UI components |
| Lucide React | Icons |
| Vitest | Frontend tests |
| React Testing Library | Component tests |
| Pytest | Backend tests |

Do not introduce another graph or canvas library without first explaining why React Flow and SVG are insufficient.

---

# 4. Core Design Principles

## 4.1 Separate Visual Elements from Infrastructure Entities

This is one of the most important architectural rules.

Phase 1 introduces visual topology elements, not fully defined infrastructure components.

A visual node represents an element displayed on the canvas.

In future phases, it will be associated with an infrastructure entity.

Example:

```text
Visual Topology Node
    |
    +-- Visual ID
    +-- Display Name
    +-- Visual Type
    +-- Position
    +-- Dimensions
    +-- Appearance
    |
    +-- Future Component Reference
```

Do not store infrastructure-specific information directly inside canvas state when it belongs to the future inventory module.

For example, IP addresses, operating systems, CPU, memory, and ownership do not belong in the Phase 1 visual node model.

## 4.2 Separate Diagram Data from Canvas Interaction State

Maintain a distinction between:

**Persistent Diagram Data**

Information that must survive application restarts.

**Temporary Interaction State**

Information required only while interacting with the canvas.

Examples of temporary state:

- Current selection.
- Active drawing tool.
- Pointer position.
- Current drag operation.
- Temporary connection preview.
- Open context menu.
- Active keyboard shortcut state.

Temporary interaction state must not be written to SQLite unnecessarily.

## 4.3 Single Source of Truth

The topology editor must maintain one authoritative frontend graph state during interaction.

Do not maintain independent competing copies of nodes and edges across multiple Zustand stores or React Flow internal state.

Use a controlled React Flow configuration and a clearly defined state-management strategy.

## 4.4 Stable Identification

Every diagram, visual node, visual edge, and annotation must have a stable unique identifier.

Never use node labels or array indexes as identifiers.

Moving or renaming a node must not change its identity.

---

# 5. Topology Workspace UI

## 5.1 Main Layout

Implement the following workspace structure:

```text
+--------------------------------------------------------------+
| InfraFlow                         Diagram Name       Save    |
+--------------------------------------------------------------+
|                                                              |
|  LEFT SIDEBAR        TOPOLOGY CANVAS       RIGHT PROPERTIES  |
|                                                              |
|  Navigation          +----------------+    Selected Element  |
|                      |                |                      |
|  Diagram Tools       |                |    Properties        |
|  - Select            |    Node A      |    - Name            |
|  - Connect           |       |        |    - Type            |
|  - Text              |       v        |    - Position        |
|  - Rectangle         |    Node B      |    - Dimensions      |
|  - Ellipse           |                |                      |
|  - Freehand          |                |                      |
|                      |                |                      |
|                      |                |                      |
|                      +----------------+                      |
|                                                              |
|  Canvas Controls                         Minimap              |
|  Zoom / Fit / Undo / Redo                                     |
+--------------------------------------------------------------+
```

The exact visual design may be refined during implementation, but the functional layout must be preserved.

## 5.2 Top Toolbar

The top toolbar should contain:

- Diagram name.
- Save action.
- Save status indicator.
- Undo.
- Redo.
- Zoom in.
- Zoom out.
- Fit view.
- Zoom percentage.
- Search or find node placeholder if practical.

Do not implement unrelated dashboard navigation or advanced application settings.

## 5.3 Left Toolbar

Provide tools for:

- Select.
- Connect.
- Add node.
- Text annotation.
- Rectangle.
- Ellipse.
- Freehand drawing.

Tool selection must have a clear active visual state.

## 5.4 Main Canvas

The canvas must support:

- Node rendering.
- Edge rendering.
- Drag and drop.
- Selection.
- Multi-selection.
- Pan.
- Zoom.
- Grid.
- Connection handles.
- Drawing overlay.
- Context menus where appropriate.

## 5.5 Right Properties Panel

The properties panel must react to the current selection.

For Phase 1:

**No Selection**
- Show general canvas information or helpful instructions.

**Single Node Selected**
- Display node properties.
- Allow editing the display name and visual type.
- Allow editing position and dimensions where appropriate.

**Single Edge Selected**
- Display edge properties.
- Allow editing its label and visual style.

**Annotation Selected**
- Display annotation properties.
- Allow editing text or appearance.

**Multiple Elements Selected**
- Display the selection count.
- Provide supported bulk operations where appropriate.

Do not display future infrastructure attributes such as IP, operating system, or server specifications.

---

# 6. Visual Topology Nodes

## 6.1 Node Types

Create a basic extensible custom-node system.

Initial visual node types:

- Generic Server.
- Generic Device.
- Generic Service.
- Generic External Entity.
- Generic Custom Node.

These are visual categories only.

They must not be treated as complete infrastructure classifications.

Future phases may introduce additional infrastructure-specific node types or associate these visual nodes with actual infrastructure entities.

## 6.2 Node Properties

Each node must support:

| Property | Description |
|---|---|
| id | Stable unique identifier |
| diagram_id | Parent diagram |
| component_id | Optional future infrastructure reference |
| label | Display name |
| visual_type | Node appearance category |
| position_x | Horizontal canvas position |
| position_y | Vertical canvas position |
| width | Node width |
| height | Node height |
| style_data | Validated visual customization data |
| created_at | Creation timestamp |
| updated_at | Last modification timestamp |

`component_id` must be nullable in Phase 1.

Do not create a fake infrastructure component merely to satisfy this reference.

## 6.3 Node Interaction

Users must be able to:

- Add a node.
- Select a node.
- Move a node.
- Rename a node.
- Change its visual type.
- Resize a node.
- Duplicate a node.
- Delete a node.
- Select multiple nodes.
- Move multiple selected nodes together.

When a node is duplicated, generate a new ID.

Do not duplicate its persistent identity.

## 6.4 Node Appearance

Use a consistent visual design system.

Requirements:

- Clear node boundaries.
- Consistent typography.
- Appropriate iconography.
- Readable labels.
- Distinct visual types.
- Clear selection indicators.
- Visible connection handles when appropriate.

Visual appearance must be data-driven rather than hardcoded independently in every node component.

---

# 7. Directional Edges

## 7.1 Edge Purpose

An edge represents a visual directional relationship between two visual topology nodes.

In Phase 1, it is a canvas relationship only.

It is not yet a fully documented network connection.

## 7.2 Edge Properties

Each edge should support:

| Property | Description |
|---|---|
| id | Stable unique identifier |
| diagram_id | Parent diagram |
| connection_id | Optional future connection reference |
| source_node_id | Source visual node |
| target_node_id | Destination visual node |
| label | Optional display label |
| edge_type | Visual edge style |
| animated | Optional visual animation |
| style_data | Validated visual customization |
| created_at | Creation timestamp |
| updated_at | Last modification timestamp |

`connection_id` must be nullable in Phase 1.

Do not create a NetworkConnection business record in this phase.

## 7.3 Edge Creation

Users must be able to:

1. Activate the Connect tool.
2. Select or drag from a source node handle.
3. Connect to a destination node handle.
4. Create a directional edge.
5. Cancel an incomplete connection.

Connection creation must validate that both endpoints exist within the same diagram.

## 7.4 Edge Direction

Directional arrows must be visible.

The arrow represents the visual direction from source to destination.

Do not infer actual network traffic or connectivity from an edge.

## 7.5 Edge Editing

Users must be able to:

- Select an edge.
- Rename its label.
- Change its visual style.
- Delete it.

Support multiple edges between the same pair of nodes where technically appropriate.

The data model must not assume that only one relationship can exist between two nodes.

## 7.6 Node Deletion

When deleting a node:

- Its dependent visual edges must be handled consistently.
- The user must receive a clear indication when related edges will also be deleted.
- The operation must be undoable.
- Database persistence must not leave orphaned edges.

---

# 8. Drawing and Annotation Layer

## 8.1 Architecture

Use SVG as a separate drawing and annotation layer.

The SVG layer must coexist with React Flow without interfering with normal graph interaction.

Define clear interaction modes so that:

- Selection mode interacts with nodes and edges.
- Drawing mode captures drawing interactions.
- Text mode places annotations.
- Shape mode creates visual shapes.

Avoid pointer-event conflicts between the SVG layer and React Flow.

## 8.2 Supported Annotation Types

Initial supported types:

- Text.
- Rectangle.
- Ellipse.
- Freehand path.

## 8.3 Annotation Properties

Each annotation should support:

| Property | Description |
|---|---|
| id | Stable unique identifier |
| diagram_id | Parent diagram |
| annotation_type | Text, rectangle, ellipse, or freehand |
| position_x | Horizontal position |
| position_y | Vertical position |
| width | Width |
| height | Height |
| content | Text or drawing data |
| style_data | Validated appearance configuration |
| z_index | Visual stacking order |
| created_at | Creation timestamp |
| updated_at | Last modification timestamp |

For freehand drawings, store a normalized and validated representation of the drawing path.

Do not store arbitrary executable content or unrestricted SVG markup.

## 8.4 Text Annotation

Users must be able to:

- Add text.
- Edit text.
- Move text.
- Resize its bounding area where appropriate.
- Change basic text appearance.
- Delete text.

## 8.5 Shape Annotation

Users must be able to:

- Draw rectangles.
- Draw ellipses.
- Move shapes.
- Resize shapes.
- Change basic fill and border appearance.
- Delete shapes.

## 8.6 Freehand Drawing

Users must be able to:

- Draw using pointer movement.
- Finish a drawing action.
- Select a completed drawing.
- Move a drawing.
- Delete a drawing.

Use a reasonable mechanism to avoid excessively large path data.

Do not implement complex vector editing, bezier manipulation, or professional illustration features.

## 8.7 Coordinate System

Annotations must use the same logical canvas coordinate system as topology nodes.

Zooming and panning must not cause annotations to become detached from their intended positions.

Annotations must remain correctly positioned when the viewport changes.

---

# 9. Canvas Navigation

## 9.1 Pan

Users must be able to navigate the canvas without accidentally moving nodes.

Support a predictable pan interaction, such as:

- Middle mouse drag.
- Space + left mouse drag.
- React Flow's appropriate pan configuration.

## 9.2 Zoom

Support:

- Zoom in.
- Zoom out.
- Mouse-wheel zoom where appropriate.
- Fit view.
- Reset or return to a useful viewport.

Display the current zoom percentage.

Apply reasonable minimum and maximum zoom limits.

## 9.3 Grid

Provide an optional visual grid.

Requirements:

- Consistent grid spacing.
- Clear but unobtrusive appearance.
- Optional snap-to-grid.
- Grid must not affect diagram semantics.

## 9.4 Minimap

Provide a minimap to navigate larger diagrams.

Requirements:

- Reflect node positions.
- Reflect visible diagram boundaries.
- Allow viewport navigation.
- Maintain visual consistency with the main canvas.

The minimap should be configurable or collapsible if it obstructs the workspace.

---

# 10. Undo and Redo

## 10.1 Supported Operations

Undo and redo must support meaningful canvas operations, including:

- Node creation.
- Node deletion.
- Node movement.
- Node resizing.
- Node property changes.
- Edge creation.
- Edge deletion.
- Edge property changes.
- Annotation creation.
- Annotation editing.
- Annotation deletion.

## 10.2 History Model

Implement a centralized and predictable undo/redo mechanism.

Requirements:

- Operations must have clear boundaries.
- A drag operation should generally be treated as one undoable action, not hundreds of pointer updates.
- Consecutive text edits may be grouped appropriately.
- Undo must restore related nodes and edges consistently.
- A new edit after undo must invalidate the redo branch.
- Temporary interaction state must not be added to history.

Avoid recording every mouse movement as a separate history entry.

---

# 11. Diagram Management and Persistence

## 11.1 Diagram Entity

Introduce a persistent Diagram entity.

Initial properties:

| Property | Description |
|---|---|
| id | Stable unique identifier |
| name | Diagram name |
| description | Optional description |
| created_at | Creation timestamp |
| updated_at | Last modification timestamp |

A diagram is a container for visual topology data.

## 11.2 Diagram Operations

Users must be able to:

- Create a diagram.
- Rename a diagram.
- Open a diagram.
- Save a diagram.
- Delete a diagram with confirmation.
- View available diagrams.

A basic diagram list is sufficient.

Do not implement dashboard analytics or advanced project organization.

## 11.3 Persistence Requirements

Persist:

- Diagram metadata.
- Nodes.
- Edges.
- Annotations.
- Viewport state where appropriate.

Do not persist temporary UI state such as current selection or open context menus.

## 11.4 Save Behavior

Implement reliable save behavior.

Requirements:

- Provide an explicit Save action.
- Indicate unsaved changes.
- Prevent misleading saved indicators.
- Use controlled persistence rather than saving every pointer movement.
- Ensure logically related changes are saved atomically.
- Handle failed saves without losing the current in-memory work.

A debounced autosave may be introduced only if it has clear failure handling and does not replace the explicit Save capability.

For the initial implementation, explicit Save is the primary persistence mechanism.

## 11.5 Database Transactions

Saving a diagram and its related nodes, edges, and annotations must be performed through an appropriate database transaction.

If saving fails, the database must not contain a partially updated diagram.

## 11.6 Data Integrity

- Enforce diagram ownership relationships.
- Enforce unique visual IDs.
- Validate edge endpoints.
- Prevent orphaned nodes and edges.
- Validate annotation data.
- Use appropriate foreign keys.
- Preserve stable IDs across save and reload.

---

# 12. Backend API

Introduce versioned diagram endpoints.

Suggested structure:

```text
/api/v1/diagrams
```

Required operations:

```http
GET    /api/v1/diagrams
POST   /api/v1/diagrams
GET    /api/v1/diagrams/{id}
PATCH  /api/v1/diagrams/{id}
DELETE /api/v1/diagrams/{id}
PUT    /api/v1/diagrams/{id}/content
```

The diagram content endpoint should handle the diagram's visual content as one validated persistence operation.

A diagram response should contain:

- Diagram metadata.
- Nodes.
- Edges.
- Annotations.
- Viewport information.

Do not expose SQLAlchemy internal objects directly.

Use dedicated Pydantic schemas.

Validate that referenced node IDs belong to the diagram being updated.

Do not allow arbitrary cross-diagram references.

---

# 13. Database Schema

Create the initial diagram-related tables.

## 13.1 Diagram

Stores diagram metadata.

## 13.2 DiagramNode

Stores visual topology nodes.

Important fields:

- id
- diagram_id
- component_id (nullable)
- label
- visual_type
- position_x
- position_y
- width
- height
- style_data
- created_at
- updated_at

## 13.3 DiagramEdge

Stores visual relationships.

Important fields:

- id
- diagram_id
- connection_id (nullable)
- source_node_id
- target_node_id
- label
- edge_type
- style_data
- created_at
- updated_at

## 13.4 DiagramAnnotation

Stores drawing and annotation data.

Important fields:

- id
- diagram_id
- annotation_type
- position_x
- position_y
- width
- height
- content
- style_data
- z_index
- created_at
- updated_at

## 13.5 Referential Integrity

- DiagramNode must belong to a valid diagram.
- DiagramEdge must belong to a valid diagram.
- Edge endpoints must reference valid nodes in the same diagram.
- DiagramAnnotation must belong to a valid diagram.
- Deleting a diagram must handle its dependent visual records consistently.
- Nullable future references must not require entities that do not yet exist.

Use appropriate SQLite constraints and application-level validation.

For constraints that cannot be expressed directly with the selected relational structure, enforce them through transactional service logic.

---

# 14. Interaction and Keyboard Shortcuts

Implement predictable shortcuts.

Suggested initial mapping:

| Shortcut | Action |
|---|---|
| Ctrl + S | Save diagram |
| Ctrl + Z | Undo |
| Ctrl + Shift + Z | Redo |
| Delete / Backspace | Delete selected elements |
| Ctrl + A | Select all supported canvas elements |
| Ctrl + D | Duplicate selection |
| Escape | Cancel current operation |
| Space + Drag | Pan canvas |
| Mouse Wheel | Zoom, subject to configured interaction mode |

Requirements:

- Avoid intercepting shortcuts while the user is typing in an input or textarea.
- Prevent browser defaults only when the application is handling the corresponding action.
- Provide a clear visual indication of the active tool.
- Make shortcuts consistent with standard desktop editing behavior.

---

# 15. Security Requirements

Apply the System Implementation Guidelines.

Specific Phase 1 requirements:

- Validate all diagram API inputs.
- Enforce request size limits appropriate to diagram data.
- Validate node and edge IDs.
- Validate annotation types and content.
- Restrict style properties to an explicit supported schema.
- Never render arbitrary user-provided HTML.
- Never inject untrusted SVG markup.
- Sanitize or safely render user-provided text.
- Prevent cross-diagram references.
- Use database transactions for diagram persistence.
- Do not expose local filesystem paths through diagram APIs.

Do not implement unrestricted CSS or arbitrary executable drawing content.

---

# 16. Performance Requirements

The topology engine must be designed for practical interactive use.

Requirements:

- Avoid unnecessary React Flow re-renders.
- Use stable callbacks and memoized custom node and edge components where justified.
- Avoid updating the entire graph on every pointer event unnecessarily.
- Group undo history operations appropriately.
- Keep SVG annotation rendering efficient.
- Avoid excessive DOM elements.
- Avoid unnecessary database writes.
- Load only the selected diagram's content when opening a diagram.
- Do not load all diagrams and their complete contents simultaneously.

Do not impose arbitrary node-count limits without testing.

Establish performance baselines using representative diagrams and document any limitations discovered.

---

# 17. Testing Requirements

## 17.1 Frontend Tests

Test:

- Canvas initialization.
- Node creation.
- Node selection.
- Node movement.
- Node resizing.
- Node deletion.
- Edge creation.
- Edge deletion.
- Annotation creation.
- Annotation editing.
- Undo and redo.
- Keyboard shortcuts.
- Viewport controls.
- Save state indicators.

## 17.2 Backend Tests

Test:

- Diagram creation.
- Diagram retrieval.
- Diagram update.
- Diagram deletion.
- Node persistence.
- Edge persistence.
- Annotation persistence.
- Invalid node references.
- Cross-diagram edge references.
- Invalid annotation data.
- Transaction rollback on failure.

## 17.3 Integration Tests

Verify:

1. Create a diagram.
2. Add multiple nodes.
3. Move and rename nodes.
4. Create directional edges.
5. Add annotations.
6. Save the diagram.
7. Close and reopen the diagram.
8. Verify that all visual elements retain their expected state.

Also verify that deleting a node does not leave orphaned edges.

---

# 18. Acceptance Criteria

Phase 1 is complete only when all applicable criteria pass.

## A. Topology Canvas

- [ ] React Flow is integrated.
- [ ] Main topology canvas renders correctly.
- [ ] Custom node types are implemented.
- [ ] Directional edges are implemented.
- [ ] Multiple edges between nodes are supported.
- [ ] Grid works.
- [ ] Pan and zoom work.
- [ ] Fit view works.
- [ ] Minimap works.

## B. Node Management

- [ ] Nodes can be created.
- [ ] Nodes can be selected.
- [ ] Nodes can be moved.
- [ ] Nodes can be resized.
- [ ] Nodes can be renamed.
- [ ] Nodes can be duplicated.
- [ ] Nodes can be deleted.
- [ ] Multi-selection works.

## C. Edge Management

- [ ] Edges can be created.
- [ ] Edges have visible directional arrows.
- [ ] Edges can be selected.
- [ ] Edges can be renamed.
- [ ] Edge visual styles can be changed.
- [ ] Edges can be deleted.
- [ ] Invalid edge references are rejected.

## D. Drawing

- [ ] Text annotations work.
- [ ] Rectangle annotations work.
- [ ] Ellipse annotations work.
- [ ] Freehand drawing works.
- [ ] Annotations can be selected and moved.
- [ ] Annotation editing works.
- [ ] Drawing interactions do not break normal canvas interactions.

## E. Interaction

- [ ] Undo works.
- [ ] Redo works.
- [ ] Keyboard shortcuts work.
- [ ] Tool selection works.
- [ ] Context-sensitive properties panel works.
- [ ] Temporary interaction state is not persisted unnecessarily.

## F. Persistence

- [ ] Diagram creation works.
- [ ] Diagram listing works.
- [ ] Diagram retrieval works.
- [ ] Diagram saving works.
- [ ] Diagram reopening restores its contents.
- [ ] Diagram deletion works.
- [ ] Nodes, edges, and annotations persist correctly.
- [ ] Database transactions preserve data integrity.
- [ ] Failed saves do not silently discard user changes.

## G. Quality

- [ ] Frontend tests pass.
- [ ] Backend tests pass.
- [ ] Integration tests pass.
- [ ] No critical console errors remain.
- [ ] No critical backend errors remain.
- [ ] Existing Phase 0 functionality still works.
- [ ] No unrelated features have been implemented.

---

# 19. Definition of Done

Phase 1 is complete when:

1. The interactive topology canvas is operational.
2. Nodes and edges can be created and manipulated.
3. SVG drawing and annotation capabilities work.
4. Undo and redo work for supported operations.
5. Diagram persistence works reliably.
6. Diagram data survives application restart.
7. Referential integrity is maintained.
8. Security and input-validation requirements are satisfied.
9. Relevant tests pass.
10. Phase 0 functionality remains intact.
11. All acceptance criteria have been verified.

The developer must provide a completion report containing:

- Implemented topology capabilities.
- Final database schema and migrations.
- API endpoints.
- Frontend interaction behavior.
- Supported keyboard shortcuts.
- Test results.
- Known limitations.
- Any deviations from the approved architecture.

---

# 20. Important Implementation Instructions

Before implementation:

1. Read the System Implementation Guidelines.
2. Read the Tech Stack & Architecture Specification.
3. Read the approved Phase 0 specification.
4. Inspect the actual Phase 0 implementation and database schema.
5. Identify any technical incompatibilities.
6. Explain proposed deviations before proceeding.

During implementation:

- Do not rebuild Phase 0.
- Do not replace existing working architecture without justification.
- Do not implement infrastructure inventory prematurely.
- Do not implement actual network connections prematurely.
- Do not introduce network-testing functionality.
- Do not duplicate diagram state across independent stores.
- Do not mix visual node data with infrastructure business data.
- Do not compromise persistence integrity for UI convenience.

After implementation:

- Run the required tests.
- Verify save and reload behavior.
- Verify undo and redo.
- Verify node and edge integrity.
- Verify drawing interactions.
- Verify Phase 0 regression behavior.
- Report incomplete acceptance criteria honestly.

**Do not proceed to Phase 2 automatically. Wait for explicit approval after Phase 1 has been reviewed.**

---

# 21. Final Expected Result

At the end of Phase 1, InfraFlow should have a functional interactive topology editor.

Users should be able to create a diagram, add visual elements, connect them, annotate the canvas, arrange the topology, save it, and reopen it.

The application will not yet know whether a visual node represents a real application server, database server, firewall, or another infrastructure component.

That responsibility will be introduced through the Infrastructure Inventory module in Phase 2.

**Phase 1 establishes the visual topology engine. Phase 2 will connect that visual foundation to real infrastructure entities.**