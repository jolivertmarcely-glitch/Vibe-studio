package studio.blurrr.renderer

import android.content.Context
import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Composition
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

@OptIn(androidx.media3.common.util.UnstableApi::class)
class BlurrrRendererModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BlurrrRenderer")

    AsyncFunction("getCapabilities") {
      mapOf("platform" to "android", "engine" to "Media3 Transformer", "singleClipExport" to true, "timelineComposition" to true, "timelineLimits" to listOf("Les pistes doivent commencer à 0 s.", "Aucun trou ni chevauchement dans une même piste.", "Les clips image, effets, masques et fondus ne sont pas encore pris en charge."))
    }

    AsyncFunction("getMediaInfo") { inputUri: String ->
      val context = appContext.reactContext ?: throw Exception("Contexte Android indisponible.")
      readMediaInfo(context, inputUri)
    }

    AsyncFunction("saveToGallery") Coroutine { inputUri: String ->
      val context = appContext.reactContext ?: throw Exception("Contexte Android indisponible.")
      saveToGallery(context, inputUri)
    }

    AsyncFunction("exportClip") Coroutine { inputUri: String, trimStart: Double, trimEnd: Double? ->
      val context = appContext.reactContext ?: throw Exception("Contexte Android indisponible.")
      exportSingleClip(context, inputUri, trimStart, trimEnd)
    }

    AsyncFunction("exportTimeline") Coroutine { plan: Map<String, Any?> ->
      val context = appContext.reactContext ?: throw Exception("Contexte Android indisponible.")
      exportTimeline(context, plan)
    }
  }


  private fun number(map: Map<String, Any?>, key: String, fallback: Double = 0.0): Double =
    (map[key] as? Number)?.toDouble() ?: fallback

  private fun string(map: Map<String, Any?>, key: String): String = map[key] as? String ?: ""

  /**
   * Exports a real Media3 Composition. Media3 sequences are gapless, so this first
   * implementation deliberately rejects offsets/gaps instead of silently moving clips.
   */
  private suspend fun exportTimeline(context: Context, plan: Map<String, Any?>): Map<String, Any> {
    val rawClips = plan["clips"] as? List<*> ?: throw Exception("Le plan de montage ne contient aucune piste.")
    val clips = rawClips.mapNotNull { it as? Map<String, Any?> }
    if (clips.isEmpty()) throw Exception("Le projet est vide.")
    val visual = clips.filter { string(it, "kind") == "video" || string(it, "kind") == "image" }
    if (visual.isEmpty()) throw Exception("Ajoute au moins une vidéo.")
    if (visual.any { string(it, "kind") == "image" }) throw Exception("L’export des images fixes n’est pas encore pris en charge par le moteur Android.")
    for (clip in clips) validateSupportedFeatures(clip)

    val sequences = mutableListOf<EditedMediaItemSequence>()
    val visualLayers = visual.groupBy { "${string(it, "track")}_${number(it, "layerOrder").toInt()}" }.toSortedMap()
    for ((_, layer) in visualLayers) {
      val ordered = layer.sortedBy { number(it, "timelineStart") }
      validateGaplessLayer(ordered, "vidéo")
      val items = ordered.map { toEditedItem(it) }
      sequences.add(EditedMediaItemSequence.withVideoFrom(items))
    }

    val audio = clips.filter { string(it, "kind") == "audio" }
    val audioLayers = audio.groupBy { number(it, "layerOrder").toInt() }.toSortedMap()
    for ((_, layer) in audioLayers) {
      val ordered = layer.sortedBy { number(it, "timelineStart") }
      validateGaplessLayer(ordered, "audio")
      sequences.add(EditedMediaItemSequence.withAudioFrom(ordered.map { toEditedItem(it) }))
    }

    if (sequences.isEmpty()) throw Exception("Aucune séquence audio/vidéo exploitable.")
    val composition = Composition.Builder(sequences).build()
    val output = File(context.cacheDir, "blurrr-timeline-${UUID.randomUUID()}.mp4")
    return suspendCancellableCoroutine { continuation ->
      val transformer = Transformer.Builder(context)
        .setVideoMimeType(MimeTypes.VIDEO_H264)
        .setAudioMimeType(MimeTypes.AUDIO_AAC)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: Composition, result: androidx.media3.transformer.ExportResult) {
            if (continuation.isActive) continuation.resume(mapOf(
              "uri" to Uri.fromFile(output).toString(),
              "width" to result.width,
              "height" to result.height,
              "durationMs" to result.approximateDurationMs
            ))
          }
          override fun onError(composition: Composition, result: androidx.media3.transformer.ExportResult, exception: ExportException) {
            output.delete()
            if (continuation.isActive) continuation.resumeWithException(Exception("Composition Media3 impossible : ${exception.message}"))
          }
        }).build()
      continuation.invokeOnCancellation { transformer.cancel() }
      try { transformer.start(composition, output.absolutePath) }
      catch (error: Exception) {
        output.delete()
        if (continuation.isActive) continuation.resumeWithException(error)
      }
    }
  }


  private fun validateSupportedFeatures(clip: Map<String, Any?>) {
    val name = string(clip, "id").ifBlank { "clip" }
    if (kotlin.math.abs(number(clip, "speed", 1.0) - 1.0) > 0.001) throw Exception("La vitesse variable n’est pas encore appliquée à l’export Android ($name).")
    if ((clip["speedCurve"] as? List<*>)?.isNotEmpty() == true) throw Exception("Les courbes de vitesse ne sont pas encore appliquées à l’export Android ($name).")
    if ((clip["keyframes"] as? List<*>)?.isNotEmpty() == true) throw Exception("Les images clés ne sont pas encore appliquées à l’export Android ($name).")
    if (string(clip, "blendMode").isNotBlank() && string(clip, "blendMode") != "normal") throw Exception("Le mode de fusion n’est pas encore appliqué à l’export Android ($name).")
    if ((clip["effects"] as? List<*>)?.isNotEmpty() == true || (clip["effectConfigs"] as? List<*>)?.isNotEmpty() == true) throw Exception("Les effets visuels ne sont pas encore appliqués à l’export Android ($name).")
    if (clip["mask"] != null) throw Exception("Les masques ne sont pas encore appliqués à l’export Android ($name).")
    if (clip["color"] != null) throw Exception("La colorimétrie n’est pas encore appliquée à l’export Android ($name).")
    if (string(clip, "text").isNotBlank()) throw Exception("Les calques texte ne sont pas encore composités à l’export Android ($name).")
    val transform = clip["transform"] as? Map<*, *>
    if (transform != null && (kotlin.math.abs(((transform["scale"] as? Number)?.toDouble() ?: 100.0) - 100.0) > 0.01 || kotlin.math.abs(((transform["rotation"] as? Number)?.toDouble() ?: 0.0)) > 0.01 || kotlin.math.abs(((transform["opacity"] as? Number)?.toDouble() ?: 100.0) - 100.0) > 0.01 || kotlin.math.abs(((transform["x"] as? Number)?.toDouble() ?: 0.0)) > 0.01 || kotlin.math.abs(((transform["y"] as? Number)?.toDouble() ?: 0.0)) > 0.01)) {
      throw Exception("Les transformations animées ne sont pas encore appliquées à l’export Android ($name).")
    }
    val audio = clip["audio"] as? Map<*, *>
    if (audio != null && (kotlin.math.abs(((audio["volume"] as? Number)?.toDouble() ?: 100.0) - 100.0) > 0.01 || ((audio["fadeIn"] as? Number)?.toDouble() ?: 0.0) > 0.01 || ((audio["fadeOut"] as? Number)?.toDouble() ?: 0.0) > 0.01)) {
      throw Exception("Le volume et les fondus audio ne sont pas encore appliqués à l’export Android ($name).")
    }
  }

  private fun validateGaplessLayer(layer: List<Map<String, Any?>>, label: String) {
    if (layer.isEmpty()) return
    val firstStart = number(layer.first(), "timelineStart")
    if (kotlin.math.abs(firstStart) > 0.04) throw Exception("La piste $label doit commencer à 0 s (décalage détecté : ${firstStart}s).")
    for (index in 1 until layer.size) {
      val previousEnd = number(layer[index - 1], "timelineEnd")
      val nextStart = number(layer[index], "timelineStart")
      if (kotlin.math.abs(previousEnd - nextStart) > 0.04) {
        throw Exception("La piste $label contient un trou ou un chevauchement entre deux clips. Cette disposition sera prise en charge dans une prochaine version.")
      }
    }
  }

  private fun toEditedItem(clip: Map<String, Any?>): EditedMediaItem {
    val uri = string(clip, "uri")
    if (uri.isBlank()) throw Exception("Un clip ne possède pas de fichier source.")
    val start = number(clip, "sourceStart")
    val end = number(clip, "sourceEnd")
    if (start < 0 || end <= start) throw Exception("Découpage invalide pour un clip du montage.")
    val mediaItem = MediaItem.Builder().setUri(Uri.parse(uri)).setClippingConfiguration(
      MediaItem.ClippingConfiguration.Builder().setStartPositionMs((start * 1000).toLong())
        .setEndPositionMs((end * 1000).toLong()).build()
    ).build()
    return EditedMediaItem.Builder(mediaItem).build()
  }

  private fun readMediaInfo(context: Context, input: String): Map<String, Any> {
    val retriever = android.media.MediaMetadataRetriever()
    try {
      retriever.setDataSource(context, Uri.parse(input))
      val durationMs = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      val width = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      val height = retriever.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      if (durationMs <= 0L) throw Exception("La durée de ce média n’a pas pu être lue.")
      return mapOf("duration" to durationMs / 1000.0, "width" to width, "height" to height)
    } finally {
      retriever.release()
    }
  }

  private fun saveToGallery(context: Context, input: String): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      throw Exception("L’enregistrement direct dans la galerie nécessite Android 10 ou une version ultérieure.")
    }
    val sourceUri = Uri.parse(input)
    if (sourceUri.scheme != "file") throw Exception("Le fichier MP4 à enregistrer doit être un fichier local.")
    val source = File(sourceUri.path ?: throw Exception("Chemin du fichier MP4 manquant."))
    if (!source.isFile) throw Exception("Le fichier MP4 exporté est introuvable.")

    val values = ContentValues().apply {
      put(MediaStore.Video.Media.DISPLAY_NAME, "BLURRR-${System.currentTimeMillis()}.mp4")
      put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
      put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/BLURRR Studio")
      put(MediaStore.Video.Media.IS_PENDING, 1)
    }
    val resolver = context.contentResolver
    val destination = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
      ?: throw Exception("Impossible de créer le fichier MP4 dans la galerie.")
    try {
      val output = resolver.openOutputStream(destination)
        ?: throw Exception("Impossible d’ouvrir le fichier MP4 de la galerie.")
      source.inputStream().use { inputStream -> output.use { inputStream.copyTo(it) } }
      val completed = ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }
      resolver.update(destination, completed, null, null)
      return destination.toString()
    } catch (error: Exception) {
      resolver.delete(destination, null, null)
      throw error
    }
  }

  private suspend fun exportSingleClip(context: Context, input: String, trimStart: Double, trimEnd: Double?): Map<String, Any> {
    if (trimStart < 0 || (trimEnd != null && trimEnd <= trimStart)) throw Exception("Plage de découpage invalide.")
    val mediaUri = Uri.parse(input)
    val mediaItem = MediaItem.Builder().setUri(mediaUri).setClippingConfiguration(
      MediaItem.ClippingConfiguration.Builder().setStartPositionMs((trimStart * 1000).toLong())
        .apply { if (trimEnd != null) setEndPositionMs((trimEnd * 1000).toLong()) }.build()
    ).build()
    val edited = EditedMediaItem.Builder(mediaItem).build()
    return suspendCancellableCoroutine { continuation ->
      val output = File(context.cacheDir, "blurrr-${UUID.randomUUID()}.mp4")
      val transformer = Transformer.Builder(context)
        .setVideoMimeType(MimeTypes.VIDEO_H264)
        .setAudioMimeType(MimeTypes.AUDIO_AAC)
        .addListener(object : Transformer.Listener {
          override fun onCompleted(composition: androidx.media3.transformer.Composition, result: androidx.media3.transformer.ExportResult) {
            if (continuation.isActive) continuation.resume(mapOf("uri" to Uri.fromFile(output).toString(), "width" to (result.width), "height" to result.height))
          }
          override fun onError(composition: androidx.media3.transformer.Composition, result: androidx.media3.transformer.ExportResult, exception: ExportException) {
            output.delete()
            if (continuation.isActive) continuation.resumeWithException(Exception("Export Media3 impossible: ${exception.message}"))
          }
        })
        .build()
      continuation.invokeOnCancellation { transformer.cancel() }
      try { transformer.start(edited, output.absolutePath) }
      catch (error: Exception) { output.delete(); if (continuation.isActive) continuation.resumeWithException(error) }
    }
  }
}
