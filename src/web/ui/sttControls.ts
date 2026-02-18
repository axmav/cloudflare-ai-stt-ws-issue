/**
 * STT controls UI component
 */

import { AppState } from '../types';
import { UIElements, setButtonLoading, setVisible } from './dom';

export class STTControls {
	constructor(
		private elements: UIElements,
		private onStartRecording: () => void,
		private onFileSelected: (file: File) => void,
		private onStopRecording: () => void,
		private onStartForwarding: () => void,
		private onStopForwarding: () => void,
		private onClear: () => void,
		private onExport: (format: 'vtt' | 'srt') => void,
		private onRestartNova: () => void
	) {
		this.bindEvents();
	}

	private bindEvents() {
		const { startSTTBtn, audioFileInput, stopSTTBtn, startForwardingBtn, stopForwardingBtn, clearTranscriptionBtn, exportSubtitlesBtn, restartNovaBtn } =
			this.elements;

		startSTTBtn.addEventListener('click', this.onStartRecording);
		audioFileInput.addEventListener('change', () => {
			const file = audioFileInput.files?.[0];
			if (file) {
				this.elements.audioFileName.textContent = file.name;
				this.onFileSelected(file);
			}
		});
		stopSTTBtn.addEventListener('click', this.onStopRecording);
		startForwardingBtn.addEventListener('click', this.onStartForwarding);
		stopForwardingBtn.addEventListener('click', this.onStopForwarding);
		clearTranscriptionBtn.addEventListener('click', this.onClear);

		exportSubtitlesBtn.addEventListener('click', () => {
			const format = confirm('Export as SRT? (Cancel for WebVTT)') ? 'srt' : 'vtt';
			this.onExport(format);
		});

		restartNovaBtn.addEventListener('click', this.onRestartNova);
	}

	update(state: AppState) {
		const { startSTTBtn, audioFileLabel, audioFileInput, audioFileName, stopSTTBtn, startForwardingBtn, stopForwardingBtn } = this.elements;

		const { isMicActive, isForwarding, pcConnected } = state.sttState;

		// Mic + file picker buttons (hide both when active)
		setVisible(startSTTBtn, !isMicActive);
		setVisible(audioFileLabel, !isMicActive);
		if (!isMicActive) {
			audioFileInput.value = '';
			audioFileName.textContent = '';
		}
		setVisible(stopSTTBtn, isMicActive);
		stopSTTBtn.disabled = isForwarding; // Cannot stop while forwarding

		// Forwarding buttons
		startForwardingBtn.disabled = !(isMicActive && pcConnected) || isForwarding;
		setVisible(startForwardingBtn, !isForwarding);
		setVisible(stopForwardingBtn, isForwarding);
	}

	setStartRecordingLoading(loading: boolean) {
		setButtonLoading(this.elements.startSTTBtn, loading);
	}

	setStartForwardingLoading(loading: boolean) {
		setButtonLoading(this.elements.startForwardingBtn, loading);
	}
}
