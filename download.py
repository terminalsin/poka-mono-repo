from huggingface_hub import snapshot_download, hf_hub_download
import os


def download_model(model_id: str, local_dir: str = "./models") -> str:
    """
    Download a complete model from Hugging Face Hub to a local directory.

    Args:
        model_id: The repository ID (e.g., "gpt2", "facebook/bart-large-cnn")
        local_dir: Local directory to save the model (default: "./models")

    Returns:
        Path to the downloaded model directory
    """
    # Create the local directory if it doesn't exist
    os.makedirs(local_dir, exist_ok=True)

    print(f"Downloading model '{model_id}' to '{local_dir}'...")

    # Download the entire model repository
    local_path = snapshot_download(
        repo_id=model_id,
        local_dir=os.path.join(local_dir, model_id.replace("/", "_")),
        local_dir_use_symlinks=False,  # Download actual files, not symlinks
    )

    print(f"Model downloaded successfully to: {local_path}")
    return local_path


def download_model_file(
    model_id: str, filename: str, local_dir: str = "./models"
) -> str:
    """
    Download a specific file from a Hugging Face model repository.

    Args:
        model_id: The repository ID (e.g., "gpt2", "facebook/bart-large-cnn")
        filename: Specific file to download (e.g., "config.json", "pytorch_model.bin")
        local_dir: Local directory to save the file (default: "./models")

    Returns:
        Path to the downloaded file
    """
    # Create the local directory if it doesn't exist
    os.makedirs(local_dir, exist_ok=True)

    print(f"Downloading '{filename}' from model '{model_id}'...")

    # Download the specific file
    file_path = hf_hub_download(
        repo_id=model_id,
        filename=filename,
        local_dir=os.path.join(local_dir, model_id.replace("/", "_")),
        local_dir_use_symlinks=False,
    )

    print(f"File downloaded successfully to: {file_path}")
    return file_path


if __name__ == "__main__":
    # Example usage: Download a small model
    # Uncomment one of the examples below to test:

    # Example 1: Download entire model
    # download_model("gpt2", local_dir="./models")

    # Example 2: Download specific file only
    # download_model_file("gpt2", "config.json", local_dir="./models")

    # Example 3: Download a specific model (you can change this)
    model_to_download = "gpt2"  # Change to your desired model
    download_model(model_to_download, local_dir="./models")

    print("\nDownload complete!")
