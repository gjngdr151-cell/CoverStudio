THIRD-PARTY NOTICES — Cover Studio

IS-Net (DIS) background-segmentation model
Model file: isnet-general-use.fp16w.onnx (FP16 stored weights; FP32 inference)
Original research and model: Xuebin Qin, Hang Dai, Xiaobin Hu, Deng-Ping Fan, Ling Shao, Luc Van Gool, “Highly Accurate Dichotomous Image Segmentation”, ECCV 2022.
Original project: https://github.com/xuebinqin/DIS
ONNX conversion and FP16-weight packaging: aruiki/stemstudio-isnet-onnx, commit 992ec4c5c04ed607b83d6abe7060f2a0820a627f.
Model source: https://github.com/aruiki/stemstudio-isnet-onnx
The model repository distributes this ONNX conversion under Apache License 2.0 and documents the conversion from 178.6 MB to 91.1 MB, with FP16 initializers cast to FP32 at inference.
The model is loaded and run locally on the Android device. No image is sent to a server.

ONNX Runtime for Android
Package: com.microsoft.onnxruntime:onnxruntime-android:1.22.1
Project: https://github.com/microsoft/onnxruntime
License: MIT. The ONNX Runtime license and notices are available from the upstream project.

The full Apache License 2.0 text for the IS-Net ONNX model is included in IS-NET-APACHE-2.0.txt.
