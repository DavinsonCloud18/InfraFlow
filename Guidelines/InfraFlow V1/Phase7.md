# InfraFlow — Phase 7: Export & Printing

**Version:** 1.0  
**Status:** Ready for Implementation  
**Module:** Export & Printing  
**Depends On:** Phase 0 — Foundation, Phase 1 — Topology Engine, Phase 2 — Infrastructure Inventory Management, Phase 3 — Zone & Connection Management, Phase 4 — Network Connectivity Testing, Phase 5 — Infrastructure Discovery, Phase 6 — Visualization Modes

---

## 1. Objective

Phase 7 introduces export and printing capabilities to InfraFlow.

The objective is to allow users to generate professional, shareable infrastructure diagrams and documentation from their existing topology diagrams.

Users must be able to export infrastructure visualizations into:

- PNG
- JPEG / JPG
- PDF

The export feature must support the three visualization modes introduced in Phase 6:

1. Infrastructure View
2. Network Flow View
3. Testing View

The exported result must preserve the visual meaning, layout, relationships, labels, and status indicators of the selected visualization.

### Core Principles

1. **Diagram-first export:** Export the actual topology, not the application interface.
2. **Visual consistency:** Exported diagrams must follow the same visual semantics as the interactive workspace.
3. **Flexible scope:** Users can export an entire diagram or a selected portion.
4. **Information control:** Users decide which information appears in the export.
5. **Sensitive-data protection:** Users can hide IP addresses and other sensitive information.
6. **Print-friendly:** PDF output must support practical printing and documentation.
7. **Non-destructive:** Export must never modify the original diagram or infrastructure data.

---

## 2. Export Formats

### 2.1 PNG

PNG is the preferred format for sharing topology diagrams with teammates.

Requirements:

- Lossless image output.
- Transparent or solid background options where supported.
- High-resolution export.
- Preserve colors, icons, arrows, labels, and zone boundaries.
- Support large diagrams without clipping.
- Support custom export dimensions or scale factors.

PNG should be the default image export format.

### 2.2 JPEG / JPG

JPEG is intended for smaller image files and general-purpose sharing.

Requirements:

- Configurable image quality.
- Solid background required.
- Preserve diagram proportions.
- Avoid excessive compression artifacts around text and lines.
- Support high-resolution output.

The export interface should allow users to select image quality.

### 2.3 PDF

PDF is intended for infrastructure documentation, technical reports, and printing.

Requirements:

- Support landscape and portrait orientation.
- Support standard paper sizes.
- Support fit-to-page scaling.
- Support multi-page output for large diagrams.
- Preserve readable text and diagram proportions.
- Include optional document metadata.
- Avoid clipping nodes, edges, labels, and zone boundaries.

Initial PDF implementation may embed a high-resolution rendered diagram.

Keep the architecture extensible for future vector-based PDF rendering.

---

## 3. Export Scope

Users must be able to select the content to export.

### 3.1 Entire Diagram

Export the complete diagram, including all relevant visible elements.

The export bounds must be calculated from the actual content, not merely the current viewport.

Include:

- Components.
- Zones.
- Connections.
- Annotations.
- Labels.
- Relevant visual indicators.

Do not include hidden or excluded elements.

### 3.2 Current Viewport

Export only the currently visible canvas area.

This is useful when users want to share a particular section of a large infrastructure diagram.

The export must reflect the current zoom and viewport framing without including the application interface.

### 3.3 Selected Zones

Allow users to export selected Zones and their relevant contents.

Include:

- Selected Zone boundaries.
- Components inside selected Zones.
- Connections between included components.
- Relevant annotations.

For connections where only one endpoint is included, provide a configurable behavior:

- Exclude the connection.
- Include the connection with a clearly indicated external endpoint.

Do not silently display a partial connection as though both endpoints were included.

### 3.4 Selected Components

Allow users to export selected infrastructure components and their relevant relationships.

Users should be able to choose whether to include:

- Connections between selected components only.
- Connections involving selected components and external endpoints.

External endpoints must be clearly identified when included.

### 3.5 Selection Rules

Export scope must be resolved before rendering.

The system must avoid:

- Missing connection endpoints.
- Clipped zone boundaries.
- Broken directional arrows.
- Labels outside export bounds.
- Unexpected inclusion of hidden elements.

---

## 4. Visualization Mode Selection

The export process must support all Phase 6 visualization modes.

### Infrastructure View

Emphasizes:

- Infrastructure Components.
- Component types.
- Zones.
- Environment.
- Infrastructure organization.

### Network Flow View

Emphasizes:

- Directional connections.
- Source and destination.
- Protocols.
- Ports.
- Communication paths.

### Testing View

Emphasizes:

- Verified connections.
- Failed connections.
- Untested connections.
- Error / Unknown states.
- Indirect observations.

Testing View exports must use the authoritative testing summaries established in Phase 4.

The export must not independently infer connection status from arbitrary historical test records.

### Mode Consistency

Exported diagrams must preserve the selected mode's visual semantics.

Switching the export mode must not modify the active workspace mode or any saved diagram data.

---

## 5. Export Configuration

Provide a dedicated export configuration interface.

### 5.1 General Settings

Users can configure:

- Export format.
- Export scope.
- Visualization mode.
- Background.
- Export resolution or scale.
- Padding around the diagram.

### 5.2 Diagram Information

Optional document information:

- Diagram title.
- Project or system name, if available.
- Environment.
- Description.
- Export date.
- Prepared by, if configured.

Do not invent document metadata or automatically use the operating system username as the document author.

### 5.3 Component Information

Users can select which fields appear on component nodes.

Supported fields:

- Component name.
- Hostname.
- IP address.
- Component type.
- Environment.
- Zone.

### 5.4 Connection Information

Users can select which fields appear on connections.

Supported fields:

- Connection name.
- Source and destination.
- Protocol.
- Port.
- Testing status.

### 5.5 Zone Information

Optional fields:

- Zone name.
- Zone type.
- Environment.

### 5.6 Legend

Allow users to include or exclude a legend.

The legend must explain visual semantics relevant to the selected mode.

Examples:

Infrastructure View:
- Component type icons.
- Zone representation.

Network Flow View:
- Directional arrows.
- Protocol and port labels.

Testing View:
- Verified.
- Failed.
- Untested.
- Error / Unknown.
- Indirect Observation.

The legend must not include statuses or symbols that do not appear in the exported diagram.

---

## 6. Sensitive Information Protection

Infrastructure diagrams may contain internal network information.

Export must therefore support configurable information masking.

### 6.1 Hide Sensitive Information

Users should be able to hide:

- IP addresses.
- Hostnames.
- Internal component identifiers.
- Owner information.
- Other configured sensitive fields.

The initial implementation must at minimum support hiding IP addresses and hostnames.

### 6.2 Masking Behavior

When sensitive fields are disabled:

- Do not render them into the exported diagram.
- Do not place them in PDF metadata.
- Do not include them in an export manifest or embedded text layer.
- Do not accidentally include them through tooltips or hidden UI elements.

Masking must happen in the export data/rendering layer, not only through CSS visibility.

The original InfrastructureComponent and Diagram records must remain unchanged.

### 6.3 Preview

Before exporting, show a preview of the resulting diagram.

Users must be able to confirm that sensitive information is hidden as intended.

---

## 7. Export Rendering Architecture

The export architecture must be independent from the interactive workspace UI.

### 7.1 Dedicated Export Renderer

Implement a dedicated rendering pipeline that consumes a prepared export representation.

Suggested flow:

1. User selects export configuration.
2. Frontend or backend retrieves the required diagram data.
3. Export scope is resolved.
4. Visualization mode is applied.
5. Selected display fields are applied.
6. Sensitive information is masked.
7. Export bounds are calculated.
8. Diagram is rendered.
9. Output is generated in the requested format.
10. User receives the generated file.

The export renderer must not depend on capturing the entire application DOM.

### 7.2 Shared Visual Semantics

Reuse the existing node, edge, zone, and status visual definitions wherever practical.

Avoid maintaining separate, manually duplicated visual rules for the interactive canvas and export renderer.

A shared rendering abstraction should define:

- Component appearance.
- Zone appearance.
- Connection appearance.
- Directional arrows.
- Testing status indicators.
- Labels and typography.
- Annotation appearance.

The interactive workspace and export renderer may have different rendering implementations, but they must produce consistent visual meaning.

### 7.3 Bounds Calculation

Calculate the export bounds from all included elements.

Account for:

- Node dimensions.
- Zone boundaries.
- Connection paths.
- Arrowheads.
- Edge labels.
- Annotations.
- Text dimensions.
- Export padding.

The renderer must not assume that the visible node coordinates alone represent the complete diagram bounds.

### 7.4 High-Resolution Rendering

Support configurable scale factors or output dimensions.

The implementation must maintain:

- Readable text.
- Sharp icons.
- Correct line widths.
- Consistent proportions.
- Correct positioning.

Do not use arbitrary fixed image dimensions that may cause large diagrams to become unreadable.

---

## 8. PNG and JPEG Implementation

The initial implementation may use a frontend rendering library such as `html-to-image`, provided it is compatible with the existing React Flow and SVG architecture.

However, the library must not be treated as a guarantee that arbitrarily large diagrams can be exported.

### Requirements

- Render the prepared export representation.
- Exclude application interface elements.
- Handle SVG and supported image assets correctly.
- Apply selected background settings.
- Support configurable scale.
- Handle rendering errors gracefully.
- Release temporary resources after export.

### Large Diagram Handling

Large diagrams may exceed browser canvas or memory limits.

Implement appropriate safeguards:

- Estimate output dimensions before rendering.
- Warn users when the requested output is unusually large.
- Avoid silently generating a low-resolution result.
- Provide a useful error if the export exceeds supported limits.

If necessary, consider tiled rendering or a separate rendering process in a future enhancement.

Do not silently omit parts of the diagram to make export succeed.

---

## 9. PDF Generation and Printing

### 9.1 Page Configuration

Support common paper sizes:

- A4.
- A3.
- A2.
- Letter.
- Legal.

Support:

- Landscape.
- Portrait.
- Fit to page.
- Custom scaling where practical.

### 9.2 Single-Page PDF

Suitable for small and medium diagrams.

The entire selected diagram should fit within the page boundaries.

If scaling makes labels too small to read, warn the user and recommend a larger page or multi-page output.

### 9.3 Multi-Page PDF

For large diagrams, support splitting the output across multiple pages.

Requirements:

- Preserve spatial relationships.
- Avoid cutting through nodes where practical.
- Maintain consistent scale.
- Include page identifiers.
- Provide overlap or continuation margins.
- Avoid losing connections at page boundaries.

Where an element crosses a page boundary, the continuation must be understandable.

### 9.4 Print Preview

Provide a print preview before generating the PDF.

The preview should show:

- Page orientation.
- Paper size.
- Diagram placement.
- Scaling.
- Page count.
- Margins.

Do not send content directly to the printer without user confirmation.

### 9.5 PDF Metadata

Where supported, include:

- Document title.
- Subject.
- Creation date.

Do not include sensitive information in metadata unless explicitly configured.

---

## 10. Export Preview and User Experience

The export process should be guided and predictable.

Suggested workflow:

**Step 1 — Select Scope**
- Entire diagram.
- Current viewport.
- Selected Zones.
- Selected Components.

**Step 2 — Select Visualization**
- Infrastructure View.
- Network Flow View.
- Testing View.

**Step 3 — Configure Content**
- Component labels.
- Connection labels.
- Zone labels.
- Legend.
- Metadata.

**Step 4 — Privacy**
- Hide IP addresses.
- Hide hostnames.
- Hide other supported sensitive fields.

**Step 5 — Output**
- PNG.
- JPEG.
- PDF.

**Step 6 — Preview and Export**
- Review final output.
- Confirm export.
- Generate file.

### Export Feedback

The interface should display:

- Rendering progress.
- Export status.
- File format.
- Output dimensions or page count.
- Meaningful error messages.

Avoid blocking the entire application while rendering.

---

## 11. Export Presets

Provide a small number of useful presets to reduce repetitive configuration.

Suggested presets:

### Infrastructure Documentation

- Format: PDF.
- Mode: Infrastructure View.
- Component name: Visible.
- Component type: Visible.
- Zone name: Visible.
- IP address: Optional.
- Legend: Enabled.

### Network Communication Diagram

- Format: PNG.
- Mode: Network Flow View.
- Component name: Visible.
- IP address: Optional.
- Protocol and port: Visible.
- Directional arrows: Visible.
- Legend: Enabled.

### Connectivity Test Report

- Format: PDF.
- Mode: Testing View.
- Component name: Visible.
- Connection status: Visible.
- Latest applicable test information: Visible.
- Tested At: Visible.
- Legend: Enabled.

### External Sharing

- Format: PNG.
- Mode: User-selected.
- IP address: Hidden.
- Hostname: Hidden.
- Owner information: Hidden.
- Legend: Enabled.

Presets are starting configurations only. Users must be able to modify them before exporting.

Do not introduce a complex preset management system in this phase.

---

## 12. Data and Persistence

Export configuration should be separate from infrastructure records.

The implementation may support:

- Temporary export configuration.
- Reusable export presets.
- Optional diagram-level default export preferences.

Do not create a duplicate copy of infrastructure data for export.

Generated files should not automatically be stored permanently inside the application's data directory unless the user explicitly chooses to save them there.

Export must never:

- Modify DiagramNode positions.
- Modify DiagramEdge relationships.
- Change component attributes.
- Change connection attributes.
- Modify testing records.
- Change the active visualization mode.
- Trigger network tests or discovery.

---

## 13. Suggested Technology

Reuse the existing Phase 0–6 stack.

Potential initial libraries:

| Purpose | Suggested Technology |
|---|---|
| Diagram rendering | Existing React Flow / SVG architecture |
| PNG export | html-to-image |
| JPEG export | html-to-image |
| PDF generation | jsPDF |
| Image processing | Browser Canvas API where appropriate |
| PDF preview | Existing frontend PDF rendering solution, if needed |

These are implementation candidates, not mandatory dependencies.

Before adding a package:

1. Check whether the capability already exists in the repository.
2. Verify compatibility with the current React and Vite versions.
3. Test output quality using realistic topology diagrams.
4. Assess large-diagram memory and rendering limits.
5. Avoid introducing unnecessary dependencies.

### Future Extensibility

Keep the export architecture extensible for:

- Vector-based PDF generation.
- SVG export.
- Export templates.
- Multi-diagram reports.
- Automated documentation packages.

These are not required for Phase 7.

---

## 14. Error Handling

Handle at least the following scenarios:

- Empty diagram.
- No selected components.
- Invalid export configuration.
- Unsupported output dimensions.
- Rendering timeout.
- Browser memory limitations.
- Missing or unsupported assets.
- PDF generation failure.
- Large diagram export failure.
- Incomplete visualization data.

Errors must be communicated clearly.

Do not report a successful export until the generated file is ready.

If export fails, the original diagram and application state must remain intact.

---

## 15. Security Requirements

- Apply sensitive-field masking before rendering.
- Do not expose hidden values through embedded metadata.
- Do not execute arbitrary HTML or SVG supplied by user content.
- Sanitize text before rendering.
- Use safe handling for imported images and assets.
- Do not include internal API credentials or configuration in generated files.
- Do not automatically upload exported files to external services.
- Do not transmit diagram data to third-party rendering services without explicit approval.

The initial implementation should generate exports locally.

---

## 16. Testing Requirements

### Unit Tests

- Export scope calculation.
- Diagram bounds calculation.
- Component field selection.
- Connection label formatting.
- Zone boundary calculation.
- Sensitive information masking.
- Legend generation.
- Page size and orientation calculation.
- Scale calculation.

### Integration Tests

- PNG export.
- JPEG export.
- PDF export.
- Infrastructure View export.
- Network Flow View export.
- Testing View export.
- Entire diagram export.
- Current viewport export.
- Selected Zone export.
- Selected Component export.
- External endpoint handling.
- Multi-page PDF generation.
- Export preset behavior.

### Visual Regression Tests

Validate that exported diagrams preserve:

- Node positions.
- Node dimensions.
- Zone boundaries.
- Directional arrows.
- Connection labels.
- Testing indicators.
- Annotations.
- Text readability.
- Overall proportions.

### Privacy Tests

Verify that:

- Hidden IP addresses do not appear in output.
- Hidden hostnames do not appear in output.
- Hidden values are not included in PDF metadata.
- Hidden values are not embedded in export text or hidden elements.
- Original infrastructure records remain unchanged.

### Regression Tests

Verify that Phase 0–6 functionality remains intact.

---

## 17. Acceptance Criteria

Phase 7 is complete when:

- [ ] Users can export PNG files.
- [ ] Users can export JPEG files.
- [ ] Users can export PDF files.
- [ ] Users can export the entire diagram.
- [ ] Users can export the current viewport.
- [ ] Users can export selected Zones.
- [ ] Users can export selected Components.
- [ ] Users can select all three visualization modes.
- [ ] Exported diagrams preserve visual semantics.
- [ ] Users can configure displayed component information.
- [ ] Users can configure displayed connection information.
- [ ] Users can include or exclude legends.
- [ ] Users can hide IP addresses.
- [ ] Users can hide hostnames.
- [ ] Export preview is available.
- [ ] PDF supports standard paper sizes.
- [ ] PDF supports landscape and portrait.
- [ ] PDF supports fit-to-page.
- [ ] Large diagrams are handled with appropriate safeguards.
- [ ] Multi-page PDF output preserves diagram readability.
- [ ] Export does not modify original application data.
- [ ] Export does not trigger network tests or discovery.
- [ ] Exported files do not expose masked information.
- [ ] Existing Phase 0–6 functionality remains intact.

---

## 18. Implementation Instructions for the Coding Agent

Before modifying any code:

1. Inspect the actual repository state.
2. Read the System Implementation Guidelines.
3. Read Phase 0–6 specifications.
4. Inspect the current React Flow and SVG architecture.
5. Inspect the three visualization modes.
6. Identify reusable node, edge, zone, and annotation renderers.
7. Inspect the current diagram data and layout model.
8. Verify how testing summaries are provided to Testing View.
9. Identify existing export or image-generation dependencies.
10. Test the proposed rendering approach against a representative large diagram.

### Important Implementation Rules

- Do not rebuild the topology engine.
- Do not create a second source of truth for diagram data.
- Do not use a screenshot of the entire application as the export result.
- Do not modify the original diagram during export.
- Do not expose masked information in generated files.
- Do not use CSS hiding as the only privacy mechanism.
- Do not silently reduce output resolution.
- Do not silently omit diagram elements.
- Do not introduce cloud rendering or automatic file uploads.
- Do not implement SVG export unless explicitly approved.
- Do not implement multi-diagram reports in this phase.
- Do not introduce a separate database.
- Preserve all existing Phase 0–6 functionality.

If the existing topology renderer cannot be reused directly, document the technical limitation and propose a shared rendering abstraction before implementing a separate export renderer.

Implement Phase 7 only. Do not automatically proceed to Phase 8.

---

## 19. Final Product Definition

After Phase 7, InfraFlow will allow users to transform interactive infrastructure topology diagrams into shareable and printable documentation.

Users can generate:

- PNG images for quick collaboration.
- JPEG images for lightweight sharing.
- PDF documents for technical documentation and printing.

All exports must preserve the selected visualization perspective while allowing users to control scope, information density, and sensitive data visibility.

**The exported document should represent the infrastructure diagram, not a screenshot of the InfraFlow application.**