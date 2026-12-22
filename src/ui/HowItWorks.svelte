<script lang="ts">
  // Static explainer: what happens to a file, and what to check before sharing.
</script>

<section id="how" class="how" aria-labelledby="how-title">
  <h2 id="how-title">How it works</h2>
  <dl>
    <div>
      <dt>On this device</dt>
      <dd>
        The page downloads its detection models once, then everything happens in your browser. Your files are read from
        your device and never sent anywhere. After the first visit it also works offline.
      </dd>
    </div>
    <div>
      <dt>Whole heads</dt>
      <dd>
        A face detector finds faces, including small ones in crowds. A body-pose detector places heads the face detector
        can't see: people turned away, in profile, looking down, or cut off by the edge of the frame. Each whole head
        is covered, and Size makes the boxes smaller or larger.
      </dd>
    </div>
    <div>
      <dt>Video, frame by frame</dt>
      <dd>
        Every frame is scanned first. Heads are then followed across frames, so a face the detector misses for a moment,
        or only catches as someone enters or leaves the frame, stays covered for those frames too. Then the video is
        drawn again with every head destroyed.
      </dd>
    </div>
    <div>
      <dt>Can't be undone</dt>
      <dd>
        Ordinary blur and mosaic can sometimes be reversed. Here each covered head is first reduced to a few blocks and
        mixed with random noise that stays fixed for the whole file, and only then drawn as pixelation or blur. Fill and
        noise keep nothing of the original at all.
      </dd>
    </div>
    <div>
      <dt>Nothing carried over</dt>
      <dd>
        Saved files are new files. Location, camera, date, and embedded thumbnails from the original are not copied.
        Audio in videos is kept as it was unless you choose to remove it.
      </dd>
    </div>
    <div>
      <dt>Check before you share</dt>
      <dd>
        No detector is perfect. Look closely at every photo where no heads were found, and play videos through before you
        publish. Voices, tattoos, clothing, name badges, vehicles and places can identify people too.
      </dd>
    </div>
  </dl>
  <footer class="credits">
    <p>
      Free software under the AGPL-3.0. <a href="https://github.com/marshallsfolly/anonymizer">Source code</a>.
    </p>
    <p>
      Face detection: YOLOv11n face model by AdamCodd, trained on WIDER FACE. Head placement: Ultralytics YOLO26n-pose
      (AGPL-3.0). Runs on ONNX Runtime Web; video through Mediabunny.
    </p>
  </footer>
</section>

<style>
  .how {
    max-width: 1600px;
    margin: var(--s7) auto 0;
    padding: var(--s6) var(--gutter) var(--s7);
    border-top: var(--frame);
  }
  h2 {
    font-size: var(--t-xxl);
    font-weight: 700;
    margin-bottom: var(--s6);
  }
  dl {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    column-gap: var(--s6);
    row-gap: var(--s6);
    margin: 0;
  }
  dt {
    font-weight: 700;
    font-size: var(--t-l);
    padding-top: var(--s3);
    border-top: 1px solid var(--ink);
    margin-bottom: var(--s2);
  }
  dd {
    margin: 0;
    max-width: 62ch;
    color: var(--ink);
  }
  .credits {
    margin-top: var(--s7);
    padding-top: var(--s3);
    border-top: var(--divide);
    font-size: var(--t-s);
    color: var(--mute);
    display: grid;
    gap: var(--s2);
  }
  @media (max-width: 1000px) {
    dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (max-width: 640px) {
    dl {
      grid-template-columns: 1fr;
      row-gap: var(--s5);
    }
    h2 {
      font-size: 1.625rem;
      margin-bottom: var(--s5);
    }
  }
</style>
