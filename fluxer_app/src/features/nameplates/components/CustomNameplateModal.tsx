// SPDX-License-Identifier: AGPL-3.0-or-later

import * as Modal from '@app/features/app/components/dialogs/Modal';
import {CANCEL_DESCRIPTOR} from '@app/features/i18n/utils/CommonMessageDescriptors';
import {openFilePicker} from '@app/features/messaging/utils/FilePickerUtils';
import * as NameplateCommands from '@app/features/nameplates/commands/NameplateCommands';
import styles from '@app/features/nameplates/components/CustomNameplateModal.module.css';
import {NameplateLayer} from '@app/features/nameplates/components/NameplateLayer';
import {readBlobAsDataUrl} from '@app/features/platform/utils/BlobDataUrl';
import {Button} from '@app/features/ui/button/Button';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import {Input} from '@app/features/ui/components/form/FormInput';
import Users from '@app/features/user/state/Users';
import * as AvatarUtils from '@app/features/user/utils/AvatarUtils';
import * as NicknameUtils from '@app/features/user/utils/NicknameUtils';
import {
	isSafeExternalNameplateUrl,
	NAMEPLATE_ANIMATIONS,
	NAMEPLATE_CATEGORY_MAX_LENGTH,
	NAMEPLATE_NAME_MAX_LENGTH,
	type NameplateAnimation,
	type NameplateDefinition,
	type NameplateKind,
} from '@fluxer/constants/src/NameplateConstants';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback, useMemo, useState} from 'react';

const CREATE_TITLE_DESCRIPTOR = msg({
	message: 'Create custom nameplate',
	comment: 'Modal title when an admin creates a new custom member list nameplate style.',
});
const EDIT_TITLE_DESCRIPTOR = msg({
	message: 'Edit custom nameplate',
	comment: 'Modal title when an admin edits an existing custom member list nameplate style.',
});
const SAVE_STYLE_DESCRIPTOR = msg({
	message: 'Save style',
	comment: 'Primary button label to save changes to a custom nameplate style.',
});
const CREATE_STYLE_DESCRIPTOR = msg({
	message: 'Create style',
	comment: 'Primary button label to create a new custom nameplate style.',
});
const PREVIEW_LABEL_DESCRIPTOR = msg({
	message: 'Live member list preview',
	comment: 'Label above the live nameplate preview row in the custom nameplate modal.',
});
const PREVIEW_SUBTEXT_DESCRIPTOR = msg({
	message: 'Online',
	comment: 'Short status subtitle shown inside the nameplate live preview.',
});
const NAME_LABEL_DESCRIPTOR = msg({
	message: 'Name',
	comment: 'Label for the nameplate display name input.',
});
const CATEGORY_LABEL_DESCRIPTOR = msg({
	message: 'Category',
	comment: 'Label for the nameplate category input.',
});
const KIND_CSS_DESCRIPTOR = msg({
	message: 'CSS gradient',
	comment: 'Tab label for CSS gradient animated nameplate style.',
});
const KIND_IMAGE_DESCRIPTOR = msg({
	message: 'Image / GIF',
	comment: 'Tab label for image or animated GIF nameplate style.',
});
const KIND_VIDEO_DESCRIPTOR = msg({
	message: 'Video WebM',
	comment: 'Tab label for WebM/MP4 animated video nameplate style.',
});
const UPLOAD_FILE_DESCRIPTOR = msg({
	message: 'Upload PNG / GIF / WebP',
	comment: 'Button label to pick a local image or animated GIF file for a custom nameplate.',
});
const CLEAR_UPLOAD_DESCRIPTOR = msg({
	message: 'Clear uploaded file',
	comment: 'Button label to clear the locally selected nameplate image.',
});
const FADE_MASK_DESCRIPTOR = msg({
	message: 'Apply smooth fade towards username',
	comment: 'Checkbox label toggling directional fade mask over the nameplate.',
});
const ACCENT_TINT_DESCRIPTOR = msg({
	message: 'Background accent tint',
	comment: 'Checkbox label toggling a subtle accent color tint behind the nameplate.',
});
const COLORS_LABEL_DESCRIPTOR = msg({
	message: 'Gradient colors (2 to 4)',
	comment: 'Label for CSS gradient color stops.',
});
const ADD_COLOR_DESCRIPTOR = msg({
	message: 'Add color',
	comment: 'Button label to add another color stop to a CSS nameplate gradient.',
});
const ANGLE_LABEL_DESCRIPTOR = msg({
	message: 'Gradient angle',
	comment: 'Label for CSS gradient angle slider.',
});
const ANIMATION_LABEL_DESCRIPTOR = msg({
	message: 'Animation',
	comment: 'Label for CSS nameplate animation selector.',
});
const ASSET_URL_LABEL_DESCRIPTOR = msg({
	message: 'Image URL (optional if uploading a file)',
	comment: 'Label for external image URL input in image nameplate mode.',
});
const VIDEO_URL_LABEL_DESCRIPTOR = msg({
	message: 'Animated video URL (.webm or .mp4)',
	comment: 'Label for external video URL input in video nameplate mode.',
});
const STATIC_URL_LABEL_DESCRIPTOR = msg({
	message: 'Static fallback image URL (optional)',
	comment: 'Label for optional static fallback image shown when reduced motion is enabled.',
});
const CREATED_TOAST_DESCRIPTOR = msg({
	message: 'Custom nameplate created',
	comment: 'Toast notification shown after creating a custom nameplate.',
});
const UPDATED_TOAST_DESCRIPTOR = msg({
	message: 'Custom nameplate updated',
	comment: 'Toast notification shown after updating a custom nameplate.',
});

const ANIMATION_LABELS: Readonly<Record<NameplateAnimation, string>> = {
	none: 'Static (None)',
	shimmer: 'Shimmer',
	aurora: 'Aurora',
	pulse: 'Pulse',
	wave: 'Wave',
	cyber: 'Cyber Grid',
};

interface CustomNameplateModalProps {
	existing?: NameplateDefinition;
	onSaved?: (saved: NameplateDefinition) => void;
}

export const CustomNameplateModal: React.FC<CustomNameplateModalProps> = observer(({existing, onSaved}) => {
	const {i18n} = useLingui();
	const currentUser = Users.currentUser;
	const [name, setName] = useState(existing?.name ?? '');
	const [category, setCategory] = useState(existing?.category ?? 'Custom');
	const [kind, setKind] = useState<NameplateKind>(existing?.kind ?? 'css');
	const [colors, setColors] = useState<Array<string>>(
		existing?.colors && existing.colors.length >= 2 ? [...existing.colors] : ['#0f172a', '#0284c7', '#38bdf8'],
	);
	const [angle, setAngle] = useState<number>(existing?.angle ?? 115);
	const [animation, setAnimation] = useState<NameplateAnimation>(existing?.animation ?? 'shimmer');
	const [assetUrl, setAssetUrl] = useState<string>(existing?.asset_url ?? '');
	const [staticUrl, setStaticUrl] = useState<string>(existing?.static_url ?? '');
	const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
	const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
	const [useAccentTint, setUseAccentTint] = useState<boolean>(existing ? existing.accent_color !== null : true);
	const [accentColor, setAccentColor] = useState<string>(existing?.accent_color ?? '#38bdf8');
	const [fadeMask, setFadeMask] = useState<boolean>(existing?.fade_mask ?? true);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const previewNameplate = useMemo<NameplateDefinition>(() => {
		const trimmedAssetUrl = assetUrl.trim();
		const trimmedStaticUrl = staticUrl.trim();
		let resolvedUrl: string | null = null;
		if (kind === 'image') {
			resolvedUrl = uploadedDataUrl ?? (trimmedAssetUrl || null);
		} else if (kind === 'video') {
			resolvedUrl = trimmedAssetUrl || null;
		}
		return {
			id: existing?.id ?? 'preview',
			name: name.trim() || 'Preview',
			category: category.trim() || 'Custom',
			kind,
			builtin: false,
			accent_color: useAccentTint ? accentColor : null,
			fade_mask: fadeMask,
			colors: kind === 'css' ? colors : undefined,
			angle: kind === 'css' ? angle : undefined,
			animation: kind === 'css' ? animation : undefined,
			asset_url: resolvedUrl,
			static_url: kind === 'video' ? trimmedStaticUrl || null : null,
			animated: true,
		};
	}, [
		existing?.id,
		name,
		category,
		kind,
		useAccentTint,
		accentColor,
		fadeMask,
		colors,
		angle,
		animation,
		uploadedDataUrl,
		assetUrl,
		staticUrl,
	]);

	const handleColorChange = useCallback((index: number, nextColor: string) => {
		setColors((prev) => prev.map((value, i) => (i === index ? nextColor : value)));
	}, []);

	const handleAddColor = useCallback(() => {
		setColors((prev) => (prev.length < 4 ? [...prev, '#a855f7'] : prev));
	}, []);

	const handleRemoveColor = useCallback((index: number) => {
		setColors((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== index) : prev));
	}, []);

	const handlePickFile = useCallback(async () => {
		const files = await openFilePicker({accept: 'image/png,image/jpeg,image/webp,image/gif,image/apng'});
		const file = files?.[0];
		if (!file) return;
		if (file.size > 10 * 1024 * 1024) {
			setErrorMessage('File is too large (max 10 MB).');
			return;
		}
		try {
			const dataUrl = await readBlobAsDataUrl(file);
			setUploadedDataUrl(dataUrl);
			setUploadedFileName(file.name);
			setErrorMessage(null);
		} catch {
			setErrorMessage('Could not read the selected image file.');
		}
	}, []);

	const handleSubmit = useCallback(async () => {
		const trimmedName = name.trim();
		const trimmedCategory = category.trim() || 'Custom';
		if (!trimmedName) {
			setErrorMessage('Please enter a name for this nameplate.');
			return;
		}
		const trimmedAssetUrl = assetUrl.trim();
		const trimmedStaticUrl = staticUrl.trim();
		if (kind === 'image' && !uploadedDataUrl && !trimmedAssetUrl) {
			setErrorMessage('Please upload an image/GIF or provide a public image URL.');
			return;
		}
		if (kind === 'image' && !uploadedDataUrl && !isSafeExternalNameplateUrl(trimmedAssetUrl)) {
			setErrorMessage('Please enter a valid public https:// image URL.');
			return;
		}
		if (kind === 'video' && (!trimmedAssetUrl || !isSafeExternalNameplateUrl(trimmedAssetUrl))) {
			setErrorMessage('Please enter a valid public https:// video URL (.webm or .mp4).');
			return;
		}
		if (kind === 'video' && trimmedStaticUrl && !isSafeExternalNameplateUrl(trimmedStaticUrl)) {
			setErrorMessage('Static fallback URL must be a valid public https:// URL.');
			return;
		}

		setSubmitting(true);
		setErrorMessage(null);
		try {
			const payload = {
				name: trimmedName,
				category: trimmedCategory,
				kind,
				accent_color: useAccentTint ? accentColor : null,
				fade_mask: fadeMask,
				...(kind === 'css'
					? {
							colors,
							angle,
							animation,
						}
					: {}),
				...(kind === 'image'
					? {
							...(uploadedDataUrl ? {image: uploadedDataUrl} : {asset_url: trimmedAssetUrl}),
						}
					: {}),
				...(kind === 'video'
					? {
							asset_url: trimmedAssetUrl,
							static_url: trimmedStaticUrl || null,
						}
					: {}),
			};
			const saved = existing
				? await NameplateCommands.updateNameplate(existing.id, payload)
				: await NameplateCommands.createNameplate(payload);
			ToastCommands.createToast({
				type: 'success',
				children: i18n._(existing ? UPDATED_TOAST_DESCRIPTOR : CREATED_TOAST_DESCRIPTOR),
			});
			onSaved?.(saved);
			ModalCommands.pop();
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Failed to save custom nameplate.';
			setErrorMessage(message);
		} finally {
			setSubmitting(false);
		}
	}, [
		name,
		category,
		kind,
		useAccentTint,
		accentColor,
		fadeMask,
		colors,
		angle,
		animation,
		uploadedDataUrl,
		assetUrl,
		staticUrl,
		existing,
		i18n,
		onSaved,
	]);

	const avatarUrl = currentUser
		? AvatarUtils.getUserAvatarURL({id: currentUser.id, avatar: currentUser.avatar}, false, 64)
		: '';
	const displayName = currentUser ? NicknameUtils.getNickname(currentUser) : 'Jedi Member';

	return (
		<Modal.Root size="medium" centered data-flx="nameplates.custom-nameplate-modal.root">
			<Modal.Header
				title={i18n._(existing ? EDIT_TITLE_DESCRIPTOR : CREATE_TITLE_DESCRIPTOR)}
				data-flx="nameplates.custom-nameplate-modal.header"
			/>
			<Modal.Content data-flx="nameplates.custom-nameplate-modal.content">
				<div className={styles.previewBox} data-flx="nameplates.custom-nameplate-modal.preview-box">
					<span className={styles.previewLabel} data-flx="nameplates.custom-nameplate-modal.preview-label">
						{i18n._(PREVIEW_LABEL_DESCRIPTOR)}
					</span>
					<div className={styles.previewRow} data-flx="nameplates.custom-nameplate-modal.preview-row">
						<NameplateLayer
							nameplate={previewNameplate}
							animated={true}
							data-flx="nameplates.custom-nameplate-modal.nameplate-layer"
						/>
						{avatarUrl && (
							<img
								src={avatarUrl}
								alt=""
								className={styles.previewAvatar}
								data-flx="nameplates.custom-nameplate-modal.preview-avatar"
							/>
						)}
						<div className={styles.previewIdentity} data-flx="nameplates.custom-nameplate-modal.preview-identity">
							<span className={styles.previewName} data-flx="nameplates.custom-nameplate-modal.preview-name">
								{displayName}
							</span>
							<span className={styles.previewSubtext} data-flx="nameplates.custom-nameplate-modal.preview-subtext">
								{i18n._(PREVIEW_SUBTEXT_DESCRIPTOR)}
							</span>
						</div>
					</div>
				</div>

				<div className={styles.formGrid} data-flx="nameplates.custom-nameplate-modal.form-grid">
					<div className={styles.twoCol} data-flx="nameplates.custom-nameplate-modal.two-col">
						<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.name-field">
							<label
								htmlFor="nameplate-name-input"
								className={styles.label}
								data-flx="nameplates.custom-nameplate-modal.name-label"
							>
								{i18n._(NAME_LABEL_DESCRIPTOR)}
							</label>
							<Input
								id="nameplate-name-input"
								value={name}
								maxLength={NAMEPLATE_NAME_MAX_LENGTH}
								onChange={(event) => setName(event.target.value)}
								placeholder="Bloodweb / Holo Pulse..."
								data-flx="nameplates.custom-nameplate-modal.name-input"
							/>
						</div>
						<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.category-field">
							<label
								htmlFor="nameplate-category-input"
								className={styles.label}
								data-flx="nameplates.custom-nameplate-modal.category-label"
							>
								{i18n._(CATEGORY_LABEL_DESCRIPTOR)}
							</label>
							<Input
								id="nameplate-category-input"
								value={category}
								maxLength={NAMEPLATE_CATEGORY_MAX_LENGTH}
								onChange={(event) => setCategory(event.target.value)}
								placeholder="Custom"
								data-flx="nameplates.custom-nameplate-modal.category-input"
							/>
						</div>
					</div>

					<div className={styles.segmented} role="tablist" data-flx="nameplates.custom-nameplate-modal.kind-tabs">
						<button
							type="button"
							role="tab"
							aria-selected={kind === 'css'}
							className={
								kind === 'css' ? `${styles.segmentButton} ${styles.segmentButtonActive}` : styles.segmentButton
							}
							onClick={() => setKind('css')}
							data-flx="nameplates.custom-nameplate-modal.kind-css"
						>
							<span data-flx="nameplates.custom-nameplate-modal.span">{i18n._(KIND_CSS_DESCRIPTOR)}</span>
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={kind === 'image'}
							className={
								kind === 'image' ? `${styles.segmentButton} ${styles.segmentButtonActive}` : styles.segmentButton
							}
							onClick={() => setKind('image')}
							data-flx="nameplates.custom-nameplate-modal.kind-image"
						>
							<span data-flx="nameplates.custom-nameplate-modal.span--2">{i18n._(KIND_IMAGE_DESCRIPTOR)}</span>
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={kind === 'video'}
							className={
								kind === 'video' ? `${styles.segmentButton} ${styles.segmentButtonActive}` : styles.segmentButton
							}
							onClick={() => setKind('video')}
							data-flx="nameplates.custom-nameplate-modal.kind-video"
						>
							<span data-flx="nameplates.custom-nameplate-modal.span--3">{i18n._(KIND_VIDEO_DESCRIPTOR)}</span>
						</button>
					</div>

					{kind === 'css' && (
						<>
							<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.colors-field">
								<span className={styles.label} data-flx="nameplates.custom-nameplate-modal.colors-label">
									{i18n._(COLORS_LABEL_DESCRIPTOR)}
								</span>
								<div className={styles.colorStops} data-flx="nameplates.custom-nameplate-modal.color-stops">
									{colors.map((color, index) => (
										<div
											key={`stop-${index}`}
											className={styles.colorStopChip}
											data-flx="nameplates.custom-nameplate-modal.color-stop"
										>
											<input
												type="color"
												value={color}
												onChange={(event) => handleColorChange(index, event.target.value)}
												className={styles.colorInput}
												aria-label={`Color ${index + 1}`}
												data-flx="nameplates.custom-nameplate-modal.color-input.color-change"
											/>
											<span className={styles.colorHex} data-flx="nameplates.custom-nameplate-modal.color-hex">
												{color.toUpperCase()}
											</span>
											{colors.length > 2 && (
												<button
													type="button"
													className={styles.removeStopButton}
													onClick={() => handleRemoveColor(index)}
													aria-label="Remove color"
													data-flx="nameplates.custom-nameplate-modal.remove-stop-button.remove-color"
												>
													<span data-flx="nameplates.custom-nameplate-modal.span--4">×</span>
												</button>
											)}
										</div>
									))}
									{colors.length < 4 && (
										<Button
											type="button"
											variant="secondary"
											onClick={handleAddColor}
											data-flx="nameplates.custom-nameplate-modal.add-color"
										>
											{i18n._(ADD_COLOR_DESCRIPTOR)}
										</Button>
									)}
								</div>
							</div>

							<div className={styles.twoCol} data-flx="nameplates.custom-nameplate-modal.css-options">
								<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.angle-field">
									<label
										htmlFor="nameplate-angle-input"
										className={styles.label}
										data-flx="nameplates.custom-nameplate-modal.label"
									>
										{i18n._(ANGLE_LABEL_DESCRIPTOR)}
									</label>
									<div className={styles.rangeRow} data-flx="nameplates.custom-nameplate-modal.range-row">
										<input
											id="nameplate-angle-input"
											type="range"
											min={0}
											max={360}
											value={angle}
											onChange={(event) => setAngle(Number(event.target.value))}
											className={styles.rangeInput}
											data-flx="nameplates.custom-nameplate-modal.nameplate-angle-input.set-angle.range"
										/>
										<span
											className={styles.rangeValue}
											data-flx="nameplates.custom-nameplate-modal.range-value"
										>{`${angle}°`}</span>
									</div>
								</div>

								<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.animation-field">
									<label
										htmlFor="nameplate-animation-select"
										className={styles.label}
										data-flx="nameplates.custom-nameplate-modal.label--2"
									>
										{i18n._(ANIMATION_LABEL_DESCRIPTOR)}
									</label>
									<select
										id="nameplate-animation-select"
										value={animation}
										onChange={(event) => setAnimation(event.target.value as NameplateAnimation)}
										className={styles.selectInput}
										data-flx="nameplates.custom-nameplate-modal.nameplate-animation-select.set-animation"
									>
										{NAMEPLATE_ANIMATIONS.map((option) => (
											<option key={option} value={option} data-flx="nameplates.custom-nameplate-modal.option">
												{ANIMATION_LABELS[option]}
											</option>
										))}
									</select>
								</div>
							</div>
						</>
					)}

					{kind === 'image' && (
						<>
							<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.upload-field">
								<div className={styles.uploadRow} data-flx="nameplates.custom-nameplate-modal.upload-row">
									<Button
										type="button"
										variant="secondary"
										onClick={() => void handlePickFile()}
										data-flx="nameplates.custom-nameplate-modal.upload-button"
									>
										{i18n._(UPLOAD_FILE_DESCRIPTOR)}
									</Button>
									{uploadedDataUrl && (
										<Button
											type="button"
											variant="secondary"
											onClick={() => {
												setUploadedDataUrl(null);
												setUploadedFileName(null);
											}}
											data-flx="nameplates.custom-nameplate-modal.clear-upload-button"
										>
											{i18n._(CLEAR_UPLOAD_DESCRIPTOR)}
										</Button>
									)}
									{uploadedFileName && (
										<span className={styles.hint} data-flx="nameplates.custom-nameplate-modal.hint">
											{uploadedFileName}
										</span>
									)}
								</div>
							</div>
							<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.asset-url-field">
								<label
									htmlFor="nameplate-image-url"
									className={styles.label}
									data-flx="nameplates.custom-nameplate-modal.label--3"
								>
									{i18n._(ASSET_URL_LABEL_DESCRIPTOR)}
								</label>
								<Input
									id="nameplate-image-url"
									value={assetUrl}
									onChange={(event) => {
										setAssetUrl(event.target.value);
										if (event.target.value.trim().length > 0) {
											setUploadedDataUrl(null);
											setUploadedFileName(null);
										}
									}}
									placeholder="https://elwey.fr/assets/collectibles/nameplates/.../static.png"
									data-flx="nameplates.custom-nameplate-modal.image-url-input"
								/>
							</div>
						</>
					)}

					{kind === 'video' && (
						<>
							<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.video-url-field">
								<label
									htmlFor="nameplate-video-url"
									className={styles.label}
									data-flx="nameplates.custom-nameplate-modal.label--4"
								>
									{i18n._(VIDEO_URL_LABEL_DESCRIPTOR)}
								</label>
								<Input
									id="nameplate-video-url"
									value={assetUrl}
									onChange={(event) => setAssetUrl(event.target.value)}
									placeholder="https://.../asset.webm"
									data-flx="nameplates.custom-nameplate-modal.video-url-input"
								/>
							</div>
							<div className={styles.field} data-flx="nameplates.custom-nameplate-modal.static-url-field">
								<label
									htmlFor="nameplate-static-url"
									className={styles.label}
									data-flx="nameplates.custom-nameplate-modal.label--5"
								>
									{i18n._(STATIC_URL_LABEL_DESCRIPTOR)}
								</label>
								<Input
									id="nameplate-static-url"
									value={staticUrl}
									onChange={(event) => setStaticUrl(event.target.value)}
									placeholder="https://.../static.png"
									data-flx="nameplates.custom-nameplate-modal.static-url-input"
								/>
							</div>
						</>
					)}

					<div className={styles.toggleRow} data-flx="nameplates.custom-nameplate-modal.accent-row">
						<label className={styles.checkboxLabel} data-flx="nameplates.custom-nameplate-modal.checkbox-label">
							<input
								type="checkbox"
								checked={useAccentTint}
								onChange={(event) => setUseAccentTint(event.target.checked)}
								data-flx="nameplates.custom-nameplate-modal.input.set-use-accent-tint.checkbox"
							/>
							<span data-flx="nameplates.custom-nameplate-modal.span--5">{i18n._(ACCENT_TINT_DESCRIPTOR)}</span>
						</label>
						{useAccentTint && (
							<div className={styles.colorStopChip} data-flx="nameplates.custom-nameplate-modal.color-stop-chip">
								<input
									type="color"
									value={accentColor}
									onChange={(event) => setAccentColor(event.target.value)}
									className={styles.colorInput}
									aria-label="Accent tint color"
									data-flx="nameplates.custom-nameplate-modal.color-input.set-accent-color"
								/>
								<span className={styles.colorHex} data-flx="nameplates.custom-nameplate-modal.color-hex--2">
									{accentColor.toUpperCase()}
								</span>
							</div>
						)}
					</div>

					<label className={styles.checkboxLabel} data-flx="nameplates.custom-nameplate-modal.fade-toggle">
						<input
							type="checkbox"
							checked={fadeMask}
							onChange={(event) => setFadeMask(event.target.checked)}
							data-flx="nameplates.custom-nameplate-modal.input.set-fade-mask.checkbox"
						/>
						<span data-flx="nameplates.custom-nameplate-modal.span--6">{i18n._(FADE_MASK_DESCRIPTOR)}</span>
					</label>

					{errorMessage && (
						<span className={styles.errorText} role="alert" data-flx="nameplates.custom-nameplate-modal.error">
							{errorMessage}
						</span>
					)}
				</div>
			</Modal.Content>
			<Modal.Footer data-flx="nameplates.custom-nameplate-modal.footer">
				<Button
					type="button"
					variant="secondary"
					onClick={() => ModalCommands.pop()}
					data-flx="nameplates.custom-nameplate-modal.cancel"
				>
					{i18n._(CANCEL_DESCRIPTOR)}
				</Button>
				<Button
					type="button"
					variant="primary"
					submitting={submitting}
					onClick={() => void handleSubmit()}
					data-flx="nameplates.custom-nameplate-modal.submit"
				>
					{i18n._(existing ? SAVE_STYLE_DESCRIPTOR : CREATE_STYLE_DESCRIPTOR)}
				</Button>
			</Modal.Footer>
		</Modal.Root>
	);
});
