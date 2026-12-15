from torch import nn
from torchvision import models


SUPPORTED_IMAGE_ARCHITECTURES = ("resnet50", "efficientnet_b0")


def build_image_model(architecture, class_count, pretrained=False):
    if class_count < 2:
        raise ValueError("Image classifiers require at least two classes.")

    if architecture == "resnet50":
        weights = models.ResNet50_Weights.DEFAULT if pretrained else None
        model = models.resnet50(weights=weights)
        model.fc = nn.Linear(model.fc.in_features, class_count)
        return model

    if architecture == "efficientnet_b0":
        weights = models.EfficientNet_B0_Weights.DEFAULT if pretrained else None
        model = models.efficientnet_b0(weights=weights)
        classifier = model.classifier[-1]
        model.classifier[-1] = nn.Linear(classifier.in_features, class_count)
        return model

    supported = ", ".join(SUPPORTED_IMAGE_ARCHITECTURES)
    raise ValueError(f"Unsupported image architecture. Choose one of: {supported}.")


def image_classifier_head(model, architecture):
    if architecture == "resnet50":
        return model.fc
    if architecture == "efficientnet_b0":
        return model.classifier[-1]
    raise ValueError(f"Unsupported image architecture: {architecture}.")


def image_gradcam_layer(model, architecture):
    if architecture == "resnet50":
        return model.layer4[-1]
    if architecture == "efficientnet_b0":
        return model.features[-1]
    raise ValueError(f"Grad-CAM is unsupported for {architecture}.")


def image_gradcam_layer_name(architecture):
    if architecture == "resnet50":
        return "layer4[-1]"
    if architecture == "efficientnet_b0":
        return "features[-1]"
    raise ValueError(f"Grad-CAM is unsupported for {architecture}.")


def configure_backbone_grad(model, architecture, strategy="partial"):
    """Configure parameter trainability and return (backbone_params, head_params)."""
    head = image_classifier_head(model, architecture)
    head_ids = {id(param) for param in head.parameters()}

    for param in model.parameters():
        param.requires_grad = False

    if strategy == "full":
        for param in model.parameters():
            param.requires_grad = True
    elif strategy == "partial":
        if architecture == "resnet50":
            for layer in (model.layer3, model.layer4):
                for param in layer.parameters():
                    param.requires_grad = True
        elif architecture == "efficientnet_b0":
            for layer in model.features[-3:]:
                for param in layer.parameters():
                    param.requires_grad = True
        else:
            raise ValueError(f"Unsupported architecture: {architecture}")
    elif strategy != "frozen":
        raise ValueError(f"Unsupported unfreeze strategy: {strategy}")

    for param in head.parameters():
        param.requires_grad = True

    backbone_params = [
        param
        for param in model.parameters()
        if param.requires_grad and id(param) not in head_ids
    ]
    head_params = [param for param in head.parameters() if param.requires_grad]
    return backbone_params, head_params
